// The files of a server that speaks SFTP.

import type { Item } from "glint";
import type { Behind } from "../behind.ts";
import { inPieces, joined } from "../bytes.ts";
import { leftoversOn } from "../leftovers.ts";
import { inParallel } from "../parallel.ts";
import { SaidNo, taken } from "../reasons.ts";
import type { Done, Entry, Remote, Step } from "../remote.ts";
import { say } from "../words.ts";
import {
    KIND,
    attributes,
    eight,
    nameOfPath,
    pathOf,
    pathOfName,
    text,
    type Attributes,
    type Reader,
} from "./packets.ts";
import { END, Failure, type Session } from "./session.ts";

/** How many bytes are asked for or sent at once. Each server has to take as many. */
const BLOCK = 32 << 10;

/** How many blocks are on their way at once. So a server far away is as fast as its line. */
const WINDOW = 64;

const FOR_READING = 1;
/** For writing a new file that nobody else has made. */
const FOR_WRITING = 2 | 8 | 32;

/** The part of a mode that has the type, and what it is for folders and links. */
const TYPE = 0o170000;
const FOLDER = 0o040000;
const LINK = 0o120000;

/** Renames over what is there, which version 3 itself doesn't do. */
const RENAME_OVER = "posix-rename@openssh.com";

/** What there is to know of a server beside the conversation with it. */
interface About {
    id: string;
    /** Where the person begins. It is empty for their home. */
    folder: string;
    /** Says when the person has stopped what the files are asked for. */
    signal: AbortSignal;
    behind: Behind;
}

/** The files that `session` leads to. */
export function filesOf(session: Session, { id, folder, signal, behind }: About): Remote {
    const ask = (kind: number, ...parts: (number | Uint8Array)[]) => session.ask(signal, kind, ...parts);
    const left = leftoversOn(id, (path) => session.ask(null, KIND.remove, text(path)), behind);
    /** Opens a file or a folder, and gives what the server calls that from then on. */
    const open = async (kind: number, path: string, ...how: (number | Uint8Array)[]) =>
        text((await ask(kind, text(path), ...how)).bytes());
    /** Closes what was opened, also once the person has stopped it. */
    async function close(handle: Uint8Array) {
        if (signal.aborted) void behind(() => session.ask(null, KIND.close, handle));
        else await ask(KIND.close, handle);
    }

    const attributesOf = async (path: string) => (await ask(KIND.attributes, text(path))).attributes();

    async function* list(path: string) {
        const handle = await open(KIND.openFolder, path);
        try {
            for (;;) {
                const names = await ask(KIND.readFolder, handle).catch(atEnd);
                if (!names) return;
                yield await Promise.all(entriesIn(names, path).map(followed));
            }
        } finally {
            await close(handle);
        }
    }

    /** A link as what it leads to. One that leads nowhere is a file. */
    async function followed(entry: Entry): Promise<Entry> {
        if (!entry.isLink) return entry;
        const about = await attributesOf(entry.path).catch((): Attributes => ({}));
        return { ...entryOf(entry.path, about), isLink: true };
    }

    async function* read({ path, size = 0 }: Entry, length = Infinity) {
        const handle = await open(KIND.open, path, FOR_READING, attributes({}));
        const blocks: Promise<Uint8Array>[] = [];
        let at = 0;
        try {
            for (;;) {
                // There can be more than it had when it was listed. One block at a time finds that out.
                while (blocks.length < (at < size ? WINDOW : 1) && at < length) {
                    const block = blockAt(handle, at, Math.min(BLOCK, length - at));
                    // Whoever waits for it hears of a failure.
                    block.catch(() => {});
                    blocks.push(block);
                    at += BLOCK;
                }
                const block = await blocks.shift();
                if (block?.length) yield block;
                if (!block || block.length < BLOCK) return;
            }
        } finally {
            await close(handle);
        }
    }

    /** So many bytes, or fewer at the end of the file. A server can give fewer elsewhere, too, and is asked again then. */
    async function blockAt(handle: Uint8Array, at: number, length: number): Promise<Uint8Array> {
        const parts: Uint8Array[] = [];
        for (let left = length; left > 0; left -= parts.at(-1)?.length ?? 0) {
            const answer = await ask(KIND.read, handle, eight(at + length - left), left).catch(atEnd);
            const part = answer?.bytes();
            if (!part?.length) break;
            parts.push(part);
        }
        return parts.length === 1 ? parts[0] : joined(parts);
    }

    /** Writes a file beside its place, and puts it there once it is whole. So nobody ever finds half of one. */
    async function write(path: string, file: Item, sent: Done, isNew: boolean) {
        const beside = `${parentOf(path)}.glint-${crypto.randomUUID().slice(0, 8)}.part`;
        const old = await attributesOf(path).catch((): Attributes => ({}));
        await left.during(beside, file.size > BLOCK * WINDOW, async () => {
            const handle = await open(KIND.open, beside, FOR_WRITING, attributes({}));
            try {
                await inParallel(inPieces(file.stream(), BLOCK), WINDOW, async ({ at, piece }) => {
                    await ask(KIND.write, handle, eight(at), text(piece));
                    await sent(piece.length);
                });
            } finally {
                await close(handle);
            }
            const modified = Math.floor(file.modified.getTime() / 1000);
            // Some servers don't allow this, and the file is as good without it.
            await ask(KIND.setAttributes, text(beside), attributes({ mode: old.mode, modified })).catch(() => {});
            await (isNew ? putAt : putOver)(beside, path);
        });
    }

    /** Gives a file a name that none has. Somebody else can have taken it since the folder was listed. */
    async function putAt(from: string, to: string) {
        await ask(KIND.rename, text(from), text(to)).catch(async (error) => {
            const isTaken = await attributesOf(to).catch(() => undefined);
            throw isTaken ? new SaidNo(taken()) : error;
        });
    }

    async function putOver(from: string, to: string) {
        if (session.extensions.has(RENAME_OVER)) {
            await ask(KIND.extended, text(pathOfName(RENAME_OVER)), text(from), text(to));
            return;
        }
        await ask(KIND.rename, text(from), text(to)).catch((error) => {
            if (!(error instanceof SaidNo)) throw error;
            return exchange(from, to);
        });
    }

    /**
     * The same where the server can't do it at once. The old file is moved out of the way, and removed when the new one
     * is there. The person can't stop that in between, as there would be neither of them then.
     */
    async function exchange(from: string, to: string) {
        const old = from.replace(/part$/, "old");
        const name = nameOfPath(old.slice(parentOf(old).length));
        const move = (from: string, to: string) => session.ask(null, KIND.rename, text(from), text(to));
        // They are sent together, as the page can be closed at any moment, and the server be gone.
        const [out, into] = await Promise.allSettled([move(to, old), move(from, to)]);
        if (into.status === "rejected") {
            if (out.status === "rejected") throw out.reason;
            // Somebody else can have put a file there just then.
            await move(old, to).catch(() => {
                throw new SaidNo(say("The new file can't be put there. The old one is called “{name}” now", { name }));
            });
            throw into.reason;
        }
        if (out.status === "rejected") return;
        await session.ask(null, KIND.remove, text(old)).catch((error) => {
            if (!(error instanceof SaidNo)) throw error;
            throw new SaidNo(
                say("The new file is there. The old one can't be removed, and is called “{name}” now", { name }),
            );
        });
    }

    return {
        async start() {
            const wanted = folder.replace(/^~\/?/, "") || ".";
            const answer = await ask(KIND.realPath, text(pathOfName(wanted)));
            // How many there are, which is one.
            answer.number();
            return wayTo(pathOf(answer.bytes()));
        },
        list,
        read,
        write,
        makeFolder: async (path) => void (await ask(KIND.makeFolder, text(path), attributes({}))),
        needsFolders: true,
        rename: async ({ path }, name) =>
            void (await ask(KIND.rename, text(path), text(parentOf(path) + pathOfName(name)))),
        // Of a link, only itself goes, and never what it leads to.
        remove: async ({ path, isFolder, isLink }) =>
            void (await ask(isFolder && !isLink ? KIND.removeFolder : KIND.remove, text(path))),
        removesWhole: false,
        canChange: () => true,
        childOf: (path, name) => `${path.replace(/\/$/, "")}/${pathOfName(name)}`,
        sweep: left.sweep,
    };
}

/** Takes the end of a file or a folder for nothing, and throws what is really wrong. */
function atEnd(error: unknown): undefined {
    if (!(error instanceof Failure) || error.code !== END) throw error;
}

function entriesIn(names: Reader, folder: string): Entry[] {
    const entries = Array.from({ length: names.number() }, () => {
        const path = `${folder.replace(/\/$/, "")}/${pathOf(names.bytes())}`;
        // The line that `ls -l` would have: `drwxr-xr-x 2 me me 4096 Dec 23 08:15 photos`.
        const [type] = pathOf(names.bytes());
        const about = names.attributes();
        // Some servers say only there what it is, and in the mode at most who may do what with it.
        const mode = about.mode && about.mode & TYPE ? about.mode : { d: FOLDER, l: LINK }[type];
        return entryOf(path, { ...about, mode });
    });
    return entries.filter(({ name }) => name !== "." && name !== "..");
}

function entryOf(path: string, { mode = 0, size, modified }: Attributes): Entry {
    const isFolder = (mode & TYPE) === FOLDER;
    return {
        name: nameOfPath(path.slice(parentOf(path).length)),
        path,
        isFolder,
        isLink: (mode & TYPE) === LINK,
        size: isFolder ? undefined : size,
        modified: modified === undefined ? undefined : new Date(modified * 1000),
    };
}

const parentOf = (path: string) => path.slice(0, path.lastIndexOf("/") + 1);

/** The folders from `/` to the one at `path`. */
function wayTo(path: string): Step[] {
    const names = path.split("/").filter((name) => name !== "");
    const below = names.map((name, at) => ({ name: nameOfPath(name), path: `/${names.slice(0, at + 1).join("/")}` }));
    return [{ name: "/", path: "/" }, ...below];
}
