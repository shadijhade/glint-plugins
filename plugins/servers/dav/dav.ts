// A server that speaks WebDAV: https://www.rfc-editor.org/rfc/rfc4918. A path here is what stands behind the server in an
// address, so each one is written as the server itself writes it.

import type { Item } from "glint";
import type { Behind } from "../behind.ts";
import { SaidNo, taken } from "../reasons.ts";
import type { Done, Entry, Remote } from "../remote.ts";
import type { WebDav } from "../server.ts";
import { bytesOf, reasonBy, send } from "../web.ts";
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

/** The addresses of new files that were cut off on their way. Some servers keep the half of such a one. */
const halves = new Set<string>();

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

    /** Whether only a half of the `file` is at `path`, which begins as that does. Else it is somebody else's. */
    async function isHalf(path: string, file: Item): Promise<boolean> {
        for await (const there of bytesOf(ask, { path })) {
            const here = await file.bytes(0, there.length);
            return here.length === there.length && here.every((byte, at) => byte === there[at]);
        }
        return true;
    }

    async function write(path: string, file: Item, sent: Done, isNew: boolean) {
        const address = origin + path;
        // One that can't be read fails here, and not as though the server were gone.
        await file.bytes(0, 1);
        const isOver = !isNew || (halves.has(address) && (await isHalf(path, file).catch(() => false)));
        const headers = {
            "content-length": String(file.size),
            // Nextcloud and ownCloud give the file its own date by this.
            "x-oc-mtime": String(Math.floor(file.modified.getTime() / 1000)),
            // Somebody else can have put one there since the folder was listed.
            ...(!isOver && { "if-none-match": "*" }),
        };
        try {
            await does("PUT", path, { headers, body: () => file.stream().pipeThrough(counting(sent)) });
            halves.delete(address);
        } catch (error) {
            if (isNew && !(error instanceof SaidNo)) {
                halves.add(address);
                void behind(async () => {
                    if (await isHalf(path, file)) await does("DELETE", path);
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

/** Tells of each part that goes through. */
function counting(sent: Done): TransformStream<Uint8Array, Uint8Array> {
    return new TransformStream({
        async transform(part, to) {
            to.enqueue(part);
            await sent(part.length);
        },
    });
}

/** What a server says of one file in the folder at `address`. The file's own can be only a path there, or a name. */
function entryOf(response: Element, address: string): Entry {
    // Things that a file doesn't have are named too, with a 404.
    const known = childrenOf(response, "propstat").find((part) => !/ [1345]\d\d\b/.test(textAt(part, "status")));
    const [properties] = known ? childrenOf(known, "prop") : [];
    const isFolder = properties !== undefined && childrenOf(properties, "resourcetype").some(isCollection);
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
