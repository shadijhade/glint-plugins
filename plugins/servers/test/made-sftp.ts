// A server that speaks SFTP and is made up. It has its files in memory, and the habits that a test wants of it.

import { joined } from "../bytes.ts";
import { queue } from "../parallel.ts";
import { filesOf } from "../sftp/files.ts";
import { KIND, attributes, eight, packet, packetsIn, pathOf, readerOf, text, type Reader } from "../sftp/packets.ts";
import { sessionWith, type Carrier } from "../sftp/session.ts";
import { bytesOf, inTurn } from "./made.ts";

const HOME = "/home/me";
const ATTRIBUTES = 105;
const FILE = 0o100644;
const FOLDER = 0o040755;
const LINK = 0o120777;

/** A file with its bytes, a folder, or a link that leads somewhere. Paths have a letter for each byte. */
interface Node {
    mode: number;
    bytes?: Uint8Array;
    leadsTo?: string;
    /** In seconds since 1970. */
    modified: number;
}

export interface Habits {
    extensions?: string[];
    /** The most bytes that it gives of a file at once. */
    mostRead?: number;
    /** How many bytes of its answers come in one part. */
    partLength?: number;
    /** Whether it answers what comes together from the last to the first. */
    isBackwards?: boolean;
    /** Whether it leaves out the type of a file but for the line that `ls` would write. */
    hidesModes?: boolean;
    /** Whether it says who may do what with a file, and leaves out only its type there. */
    hidesTypes?: boolean;
    /** The code with which it refuses something, and what it says along with that. */
    refuses?(kind: number, path: string): number | undefined;
    words?: string;
}

export interface MadeSftp {
    carrier: Carrier;
    nodes: Map<string, Node>;
    /** What it was asked for, by the names in KIND: "remove /home/me/a.txt". */
    asked: string[];
    /** Is gone from one moment to the next. */
    hangsUp(): void;
}

/** What an answer has in it: its kind, and its parts. */
type Answer = [kind: number, ...parts: (number | Uint8Array)[]];

/** Something that is open: a file, or what is still to be said of a folder. */
interface Opened {
    path: string;
    left: string[];
}

const NOW = Date.parse("2026-02-03T10:20:30Z") / 1000;

const status = (code: number, words = ""): Answer => [KIND.status, code, text(words), text("")];

/** What the plugin asks a server for, and the person's way to stop that. */
export async function connect({ carrier }: MadeSftp, folder = "") {
    const session = await sessionWith(carrier);
    const stop = new AbortController();
    const behind = async (work: () => Promise<unknown>) => void (await work().catch(() => {}));
    return { session, stop, remote: filesOf(session, { id: "sftp", folder, signal: stop.signal, behind }) };
}

/** A server with files by their paths below the person's home, and links to what else is there. */
export function madeSftp(
    texts: Record<string, string | Uint8Array>,
    habits: Habits = {},
    links: Record<string, string> = {},
): MadeSftp {
    const nodes = nodesOf(texts, links);
    const said = queue<Uint8Array>();
    const answers = queue<Uint8Array>();
    const asked: string[] = [];
    const does = answersOf(nodes, habits);
    const opened = new Map<string, Opened>();
    let isGone = false;

    async function listen() {
        for await (const all of said.waits()) {
            const now: Uint8Array[] = [];
            for await (const request of packetsIn(inTurn(joined(all)))) now.push(answerTo(request));
            if (!isGone) answers.add(joined(habits.isBackwards ? now.reverse() : now));
        }
        answers.end();
    }

    function answerTo(request: Uint8Array): Uint8Array {
        const kind = request[0];
        const has = readerOf(request.subarray(1));
        if (kind === KIND.init) {
            const extensions = habits.extensions?.flatMap((name) => [text(name), text("1")]) ?? [];
            return packet(KIND.version, has.number(), ...extensions);
        }
        const id = has.number();
        const first = pathOf(has.bytes());
        const path = opened.get(first)?.path ?? first;
        const [name] = Object.entries(KIND).find(([, value]) => value === kind) ?? [];
        asked.push(`${name} ${path}`);
        const code = habits.refuses?.(kind, path);
        const [answer, ...parts] = code === undefined ? does(kind, first, has, opened) : status(code, habits.words);
        return packet(answer, id, ...parts);
    }

    void listen();
    return {
        nodes,
        asked,
        hangsUp() {
            isGone = true;
            answers.end();
        },
        carrier: {
            heard: inParts(answers.waits(), habits.partLength ?? Infinity),
            says: said.add,
            end: said.end,
        },
    };
}

async function* inParts(all: AsyncIterable<Uint8Array[]>, length: number) {
    for await (const some of all) {
        const bytes = joined(some);
        for (let at = 0; at < bytes.length; at += length) yield bytes.subarray(at, at + length);
    }
}

function nodesOf(texts: Record<string, string | Uint8Array>, links: Record<string, string>): Map<string, Node> {
    const nodes = new Map<string, Node>();
    const folder = { mode: FOLDER, modified: NOW };
    for (const path of ["", "/home", HOME]) nodes.set(path, folder);
    for (const [path, data] of Object.entries(texts)) {
        const names = path.split("/");
        for (let at = 1; at < names.length; at += 1) nodes.set(`${HOME}/${names.slice(0, at).join("/")}`, folder);
        const bytes = typeof data === "string" ? bytesOf(data) : data;
        if (!path.endsWith("/")) nodes.set(`${HOME}/${path}`, { mode: FILE, bytes, modified: NOW });
    }
    for (const [path, leadsTo] of Object.entries(links)) {
        nodes.set(`${HOME}/${path}`, { mode: LINK, leadsTo, modified: NOW });
    }
    return nodes;
}

const parentOf = (path: string) => path.slice(0, path.lastIndexOf("/"));

/** Answers each kind of request. The `first` thing in it is a path, or the name of what is open. */
function answersOf(nodes: Map<string, Node>, { mostRead = Infinity, hidesModes = false, hidesTypes }: Habits) {
    let last = 0;
    const children = (path: string) => [...nodes.keys()].filter((other) => other !== "" && parentOf(other) === path);
    const plain = (path: string) => path.replace(/\/$/, "");
    const found = (path: string): Node | undefined => {
        const node = nodes.get(plain(path));
        return node?.leadsTo === undefined ? node : nodes.get(node.leadsTo);
    };

    function about({ mode, bytes, modified }: Node): Uint8Array {
        const flags = Uint8Array.of(0, 0, 0, hidesModes ? 9 : 13);
        const time = attributes({ modified }).subarray(4);
        return joined([
            flags,
            eight(bytes?.length ?? 0),
            ...(hidesModes ? [] : [attributes({ mode: hidesTypes ? mode & 0o777 : mode }).subarray(4)]),
            time,
        ]);
    }

    function entry(path: string): Uint8Array[] {
        const node = nodes.get(path) ?? { mode: FOLDER, modified: NOW };
        const letter = { [FOLDER]: "d", [LINK]: "l" }[node.mode] ?? "-";
        const name = path.slice(path.lastIndexOf("/") + 1);
        return [text(name), text(`${letter}rw-r--r-- 1 me me 0 Feb  3 10:20 ${name}`), about(node)];
    }

    const opens = (path: string, left: string[], opened: Map<string, Opened>): Answer => {
        const handle = `handle ${(last += 1)}`;
        opened.set(handle, { path, left });
        return [KIND.handle, text(handle)];
    };

    function openFile(path: string, has: Reader, opened: Map<string, Opened>): Answer {
        const flags = has.number();
        const isNew = (flags & 32) !== 0;
        if (isNew === nodes.has(path)) return status(isNew ? 4 : 2, "Failure");
        if (isNew) nodes.set(path, { mode: FILE, bytes: new Uint8Array(), modified: 0 });
        return opens(path, [], opened);
    }

    function write(node: Node | undefined, has: Reader): Answer {
        const at = has.number() * 2 ** 32 + has.number();
        const bytes = has.bytes();
        const old = node?.bytes ?? new Uint8Array();
        const all = new Uint8Array(Math.max(old.length, at + bytes.length));
        all.set(old);
        all.set(bytes, at);
        if (node) node.bytes = all;
        return status(0);
    }

    function read(node: Node | undefined, has: Reader): Answer {
        const at = has.number() * 2 ** 32 + has.number();
        const part = node?.bytes?.subarray(at, at + Math.min(has.number(), mostRead));
        return part?.length ? [KIND.data, text(part)] : status(1, "End of file");
    }

    function rename(from: string, to: string, isOver: boolean): Answer {
        if (nodes.has(to) && !isOver) return status(4, "Failure");
        for (const path of [...nodes.keys()].filter((path) => path === from || path.startsWith(`${from}/`))) {
            const node = nodes.get(path);
            if (node) nodes.set(to + path.slice(from.length), node);
            nodes.delete(path);
        }
        return status(0);
    }

    function removes(path: string, isFolder: boolean): Answer {
        if ((nodes.get(path)?.mode === FOLDER) !== isFolder || children(path).length) return status(4, "Failure");
        return status(nodes.delete(path) ? 0 : 2);
    }

    return (kind: number, first: string, has: Reader, opened: Map<string, Opened>): Answer => {
        const node = found(opened.get(first)?.path ?? first);
        if (kind === KIND.realPath) {
            const whole = first.startsWith("/") ? first : first === "." ? HOME : `${HOME}/${first}`;
            return found(whole) ? [KIND.names, 1, text(whole), text(whole), attributes({})] : status(2);
        }
        if (kind === KIND.open) return openFile(first, has, opened);
        if (kind === KIND.write) return write(node, has);
        if (kind === KIND.makeFolder) {
            if (node) return status(4, "Failure");
            nodes.set(first, { mode: FOLDER, modified: NOW });
            return status(0);
        }
        if (kind === KIND.rename) return rename(first, pathOf(has.bytes()), false);
        if (kind === KIND.extended) return rename(pathOf(has.bytes()), pathOf(has.bytes()), true);
        if (kind === KIND.remove || kind === KIND.removeFolder) return removes(first, kind === KIND.removeFolder);
        if (!node) return status(2, "No such file");
        if (kind === KIND.attributes) return [ATTRIBUTES, about(node)];
        if (kind === KIND.openFolder)
            return opens(first, [`${first}/.`, `${first}/..`, ...children(plain(first))], opened);
        if (kind === KIND.readFolder) {
            const some = opened.get(first)?.left.splice(0, 2) ?? [];
            return some.length ? [KIND.names, some.length, ...some.flatMap(entry)] : status(1);
        }
        if (kind === KIND.read) return read(node, has);
        if (kind === KIND.setAttributes) {
            const { mode, modified = 0 } = has.attributes();
            Object.assign(node, { modified }, mode === undefined ? {} : { mode });
        }
        if (kind === KIND.close) opened.delete(first);
        return status(0, "Success");
    };
}
