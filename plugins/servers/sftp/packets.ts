// The packets of SFTP, version 3, which all servers speak: https://datatracker.ietf.org/doc/html/draft-ietf-secsh-filexfer-02.
// Numbers begin with their highest byte, and before a text stands how long it is.

import { joined } from "../bytes.ts";
import { say } from "../words.ts";

export const KIND = {
    init: 1,
    version: 2,
    open: 3,
    close: 4,
    read: 5,
    write: 6,
    setAttributes: 9,
    openFolder: 11,
    readFolder: 12,
    remove: 13,
    makeFolder: 14,
    removeFolder: 15,
    realPath: 16,
    attributes: 17,
    rename: 18,
    status: 101,
    handle: 102,
    data: 103,
    names: 104,
    extended: 200,
};

/** No packet is longer. Where the length says more, it isn't one: the server writes a text there. */
const LONGEST = 1 << 20;

/** What is known of a file, as far as the server says it. */
export interface Attributes {
    size?: number;
    /** Its type and who may do what with it, as in Unix. */
    mode?: number;
    /** When it was changed, in seconds since 1970. */
    modified?: number;
}

/** A packet with its length: numbers of four bytes, and all else as it is. */
export function packet(kind: number, ...parts: (number | Uint8Array)[]): Uint8Array {
    const body = parts.map((part) => (typeof part === "number" ? four(part) : part));
    const length = body.reduce((sum, part) => sum + part.length, 1);
    return joined([four(length), Uint8Array.of(kind), ...body]);
}

const four = (number: number) => Uint8Array.of(number >>> 24, number >>> 16, number >>> 8, number);

/** A number of eight bytes. */
export const eight = (number: number) => joined([four(Math.floor(number / 2 ** 32)), four(number)]);

/** Bytes, or the letters of a path, with their length before them. */
export function text(of: Uint8Array | string): Uint8Array {
    const bytes = typeof of === "string" ? bytesOf(of) : of;
    return joined([four(bytes.length), bytes]);
}

/** What is to be set, or nothing. When it was read last is set with when it was changed. */
export function attributes({ mode, modified }: Attributes): Uint8Array {
    const flags = (mode === undefined ? 0 : 4) | (modified === undefined ? 0 : 8);
    const times = modified === undefined ? [] : [four(modified), four(modified)];
    return joined([four(flags), ...(mode === undefined ? [] : [four(mode)]), ...times]);
}

// A server has names in any encoding, though nearly all have UTF-8. So a path is held with a letter for each byte, and goes
// back as it came.

export const pathOf = (bytes: Uint8Array) => Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
export const pathOfName = (name: string) => pathOf(new TextEncoder().encode(name));
export const nameOfPath = (path: string) => new TextDecoder().decode(bytesOf(path));
const bytesOf = (path: string) => Uint8Array.from(path, (letter) => letter.charCodeAt(0));

/** Takes the parts of a packet, one after another. */
export interface Reader {
    number(): number;
    bytes(): Uint8Array;
    attributes(): Attributes;
    /** Whether there is more. */
    has(): boolean;
}

export function readerOf(packet: Uint8Array): Reader {
    let at = 0;
    function take(length: number) {
        if (at + length > packet.length) throw new Error(say("The server's answer is broken"));
        at += length;
        return packet.subarray(at - length, at);
    }
    const number = () => numberAt(take(4));
    const bytes = () => take(number());
    return {
        number,
        bytes,
        has: () => at < packet.length,
        attributes() {
            const flags = number();
            const size = flags & 1 ? number() * 2 ** 32 + number() : undefined;
            // Whose it is.
            if (flags & 2) take(8);
            const mode = flags & 4 ? number() : undefined;
            const modified = flags & 8 ? numberAt(take(8).subarray(4)) : undefined;
            const others = flags & 0x80000000 ? number() : 0;
            for (let other = 0; other < others; other += 1) [bytes(), bytes()];
            return { size, mode, modified };
        },
    };
}

const numberAt = ([a, b, c, d]: Uint8Array) => ((a << 24) | (b << 16) | (c << 8) | d) >>> 0;

/** The packets in what a server writes, each without its length, whatever parts that comes in. */
export async function* packetsIn(parts: AsyncIterable<Uint8Array>): AsyncIterableIterator<Uint8Array> {
    let rest = new Uint8Array();
    for await (const part of parts) {
        rest = joined([rest, part]);
        while (rest.length >= 4) {
            const length = numberAt(rest);
            if (length > LONGEST) throw new Error(notSftp(rest));
            if (rest.length < 4 + length) break;
            yield rest.subarray(4, 4 + length);
            rest = rest.subarray(4 + length);
        }
    }
}

/** What a `.bashrc` with an `echo` in it does to all programs that speak through SSH. */
function notSftp(said: Uint8Array): string {
    const [begin] = new TextDecoder()
        .decode(said.subarray(0, 200))
        .trim()
        .split(/[\r\n]/);
    return say("The server writes “{text}” where it should speak SFTP. Often a command in its .bashrc does that", {
        text: begin,
    });
}
