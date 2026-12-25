// A server that speaks WebDAV: https://www.rfc-editor.org/rfc/rfc4918. A path here is what stands behind the server in an
// address, so each one is written as the server itself writes it.

import type { Item } from "glint";
import type { Behind } from "../behind.ts";
import { sameIn } from "../bytes.ts";
import { SaidNo, taken } from "../reasons.ts";
import type { Done, Entry, Remote } from "../remote.ts";
import type { WebDav } from "../server.ts";
import { bytesIn, bytesOf, reasonBy, send } from "../web.ts";
import { say } from "../words.ts";
import { childrenOf, readXml, textAt, type Element } from "../xml.ts";
import { signInFor, type SignIn } from "./sign-in.ts";

/** What there is to know of each file. The answer has only that. */
const WANTED =
    '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop>' +
    "<d:resourcetype/><d:getcontentlength/><d:getlastmodified/></d:prop></d:propfind>";

/** What goes along with a request. The body is made anew when it has to be sent once more. */
interface Along {
    headers?: Record<string, string>;
    body?: () => string | ReadableStream;
}

/** What an answer means here that means something else, or nothing, elsewhere. */
const REASONS: Record<number, () => string> = {
    401: () => say("The server doesn't take this user and password"),
    405: () => say("This address doesn't speak WebDAV"),
    409: () => say("The folder that it goes into isn't there"),
    412: taken,
    423: () => say("It is locked on the server, as somebody has it open"),
};

/**
 * The addresses of new files that were cut off on their way, and how many bytes of each went off at most. Some servers
 * keep the half of such a one.
 */
const halves = new Map<string, number>();

/** How much is compared at each end of what is there of a large file. */
const END = 4 << 20;

/** The files below the address of a server. */
export function davOf({ address, user }: WebDav, password: string, behind: Behind): Remote {
    const { origin, pathname } = new URL(address);
    /** How the server wants to be signed in to, once it has said that. */
    let signIn: SignIn | undefined;

    async function ask(method: string, path: string, { headers, body }: Along = {}): Promise<Response> {
        for (let isSecond = false; ; isSecond = true) {
            const authorization = await signIn?.(method, path);
            const all = { ...headers, ...(authorization && { authorization }) };
            const answer = await send(origin + path, { method, headers: all, body: body?.() });
            if (answer.ok) return answer;
            await answer.body?.cancel();
            const asked = answer.headers.get("www-authenticate");
            // What Digest signs with holds only for a time, and then the server wants it anew.
            if (answer.status !== 401 || !asked || !user || isSecond) throw new SaidNo(reasonIn(answer, method));
            signIn = signInFor(asked, user, password);
        }
    }

    function reasonIn(answer: Response, method: string): string {
        const { status } = answer;
        if (status === 401 && !user) return say("The server wants a user and a password");
        // What is there already can't be made.
        if (status === 405 && method === "MKCOL") return taken();
        // It gives its lists by WebDAV, and takes nothing.
        if (status === 405 && method !== "PROPFIND") return say("This server can't do that");
        return REASONS[status]?.() ?? reasonBy(answer, address);
    }

    /** Asks for something whose answer has nothing to read. A 207 has many parts, which say what wasn't done. */
    async function does(method: string, path: string, along?: Along): Promise<number> {
        const { status, body } = await ask(method, path, along);
        await body?.cancel();
        return status;
    }

    async function* list(path: string) {
        const headers = { depth: "1", "content-type": "application/xml; charset=utf-8" };
        const answer = await ask("PROPFIND", path, { headers, body: () => WANTED });
        if (answer.status !== 207) throw new Error(say("This address doesn't speak WebDAV"));
        const responses = childrenOf(readXml(await answer.text()), "response");
        const all = responses.map((response) => entryOf(response, origin + path));
        const here = decoded(path);
        yield all.filter((entry) => decoded(entry.path) !== here);
    }

    /**
     * How much there is at `path` of a `file` that was cut off, if the server lets anybody see that. Other bytes, or
     * more than went off, are somebody else's, and an error. Of a large one only the ends are compared: to read all of
     * it would take as long as sending it did.
     */
    async function partAt(path: string, file: Item): Promise<number | undefined> {
        const all = await ask("GET", path).catch((error) => {
            if (error instanceof SaidNo) return undefined;
            throw error;
        });
        if (!all) return undefined;
        const size = Number(all.headers.get("content-length") ?? 0);
        const isLarge = size > 2 * END;
        const count = await sameIn(file, bytesIn(all, isLarge ? END : undefined));
        const most = halves.get(origin + path) ?? 0;
        if (count === undefined || count > most || size > most) {
            // Some servers give a page for what isn't there.
            if (!(await isThere(path))) return undefined;
            throw new SaidNo(taken());
        }
        if (!isLarge) return count;
        const at = size - END;
        const end = await ask("GET", path, { headers: { range: `bytes=${at}-${size - 1}` } });
        // Some servers give the whole file though they were asked for a part.
        const isSame = (await sameIn(file, bytesIn(end), end.status === 206 ? at : 0)) !== undefined;
        if (!isSame) throw new SaidNo(taken());
        return size;
    }

    /** Whether the server knows of anything at `path`. */
    async function isThere(path: string): Promise<boolean> {
        try {
            await does("PROPFIND", path, { headers: { depth: "0" } });
            return true;
        } catch (error) {
            if (error instanceof SaidNo) return false;
            throw error;
        }
    }

    async function write(path: string, file: Item, sent: Done, isNew: boolean) {
        const address = origin + path;
        // One that can't be read fails here, and not as though the server were gone.
        await file.bytes(0, 1);
        const isOver = !isNew || (halves.has(address) && (await partAt(path, file)) !== undefined);
        const headers = {
            "content-length": String(file.size),
            // Nextcloud and ownCloud give the file its own date by this.
            "x-oc-mtime": String(Math.floor(file.modified.getTime() / 1000)),
            // Somebody else can have put one there since the folder was listed.
            ...(!isOver && { "if-none-match": "*" }),
        };
        let gone = 0;
        // All of it goes off once more when the server wants a new sign-in. That is told only once.
        const tell = async (far: number) => {
            const more = Math.max(far - gone, 0);
            gone += more;
            await sent(more);
        };
        try {
            await does("PUT", path, { headers, body: () => file.stream().pipeThrough(counting(tell)) });
            halves.delete(address);
        } catch (error) {
            if (isNew && !(error instanceof SaidNo)) {
                halves.set(address, Math.max(halves.get(address) ?? 0, gone));
                void behind(async () => {
                    const size = await partAt(path, file);
                    // What has come whole stays, and the next time the file goes over it.
                    if (size === undefined || size === file.size) return;
                    await does("DELETE", path);
                    halves.delete(address);
                });
            }
            throw error;
        }
    }

    const childOf = (path: string, name: string, isFolder: boolean) =>
        path + encodeURIComponent(name) + (isFolder ? "/" : "");

    return {
        start: async () => [{ name: "", path: pathname }],
        list,
        read: (file, length) => bytesOf(ask, file, length),
        write,
        makeFolder: async (path) => void (await does("MKCOL", path)),
        needsFolders: true,
        async rename({ path, isFolder }, name) {
            const folder = path.slice(0, path.replace(/\/$/, "").lastIndexOf("/") + 1);
            const headers = { destination: origin + childOf(folder, name, isFolder), overwrite: "F" };
            if ((await does("MOVE", path, { headers })) === 207)
                throw new SaidNo(say("The server didn't rename all that is in it"));
        },
        async remove({ path }) {
            if ((await does("DELETE", path)) === 207)
                throw new SaidNo(say("The server didn't remove all that is in it"));
        },
        removesWhole: true,
        canChange: () => true,
        childOf,
        linkTo: async ({ path }) => origin + path,
    };
}

/** Tells with each part that goes through how many bytes those are by now. */
function counting(tell: (far: number) => Promise<void>): TransformStream<Uint8Array, Uint8Array> {
    let far = 0;
    return new TransformStream({
        async transform(part, to) {
            far += part.length;
            to.enqueue(part);
            await tell(far);
        },
    });
}

/** What a server says of one file in the folder at `address`. The file's own can be only a path there, or a name. */
function entryOf(response: Element, address: string): Entry {
    // It can be said in several parts. Things that a file doesn't have are named too, with a 404.
    const known = childrenOf(response, "propstat").filter((part) => !/ [1345]\d\d\b/.test(textAt(part, "status")));
    const children = known.flatMap((part) => childrenOf(part, "prop")).flatMap((all) => all.children);
    const properties: Element = { name: "prop", children, text: "" };
    const isFolder = childrenOf(properties, "resourcetype").some(isCollection);
    const path = new URL(textAt(response, "href"), address).pathname.replace(/\/*$/, isFolder ? "/" : "");
    const modified = new Date(textAt(properties, "getlastmodified"));
    const size = textAt(properties, "getcontentlength");
    return {
        name: decoded(/[^/]*\/?$/.exec(path)?.[0] ?? ""),
        path,
        isFolder,
        size: isFolder || size === "" ? undefined : Number(size),
        modified: Number.isNaN(modified.getTime()) ? undefined : modified,
    };
}

const isCollection = (type: Element) => childrenOf(type, "collection").length > 0;

/** A path as a person reads it, without a `/` at its end. Two that lead to one thing are the same here. */
function decoded(path: string): string {
    const plain = path.replace(/\/$/, "");
    try {
        return decodeURIComponent(plain);
    } catch {
        // Its letters aren't in UTF-8, so each byte is taken for one.
        return plain.replace(/%([\da-f]{2})/gi, (_, code: string) => String.fromCharCode(parseInt(code, 16)));
    }
}
