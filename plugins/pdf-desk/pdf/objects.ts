// Reads an object from where it stands in the file.

import { latin, type Bytes } from "./bytes.ts";
import { isWord, read, type Cursor } from "./parse.ts";
import type { Source } from "./source.ts";
import { isDict, isNumber, type Dict, type Home, type Stream, type Value } from "./values.ts";

/** An object as it stands in the file: `12 0 obj … endobj`. */
export interface Found {
    readonly number: number;
    readonly generation: number;
    readonly value: Value;
    /** Where the bytes of a stream begin, if it is one. `value` is its dictionary then. */
    readonly start?: number;
}

/** A stream as it stands in the file, where its bytes begin at `start`. */
export interface Standing {
    readonly dict: Dict;
    readonly source: Source;
    readonly start: number;
    size(): Promise<number>;
}

/** How much is read for an object at first, as hardly any is longer, and how much at most. */
const WINDOW = 4 << 10;
const MOST_WINDOW = 128 << 20;

/** Has `reads` read from `at` on, with as many bytes as it needs. */
export async function readFrom<Read>(
    source: Source,
    home: Home,
    at: number,
    reads: (cursor: Cursor) => Read,
): Promise<Read> {
    for (let length = WINDOW; ; length *= 8) {
        const bytes = await source.read(at, length);
        const cursor = { bytes, at: 0, home };
        const read = reads(cursor);
        // What ends just where the bytes do may go on behind them.
        if (cursor.at < bytes.length || bytes.length < length || length >= MOST_WINDOW) return read;
    }
}

/** The object that begins at `at`. There is nothing when none does. */
export function objectAt(source: Source, home: Home, at: number): Promise<Found | undefined> {
    return readFrom(source, home, at, (cursor) => {
        const [number, generation, word] = [read(cursor), read(cursor), read(cursor)];
        if (!isWord(word) || word.word !== "obj" || typeof number !== "number" || typeof generation !== "number") {
            return undefined;
        }
        const token = read(cursor) ?? null;
        const value = isWord(token) ? null : token;
        const next = isDict(value) ? read(cursor) : undefined;
        const isStream = isWord(next) && next.word === "stream";
        return { number, generation, value, start: isStream ? at + startOfLine(cursor) : undefined };
    });
}

export function streamFrom({ dict, source, start, size }: Standing): Stream {
    async function* parts() {
        yield* source.parts(start, await size());
    }
    return { dict, size, parts };
}

/**
 * How many bytes a stream has that begins at `start`. The `length` it says counts if the stream ends there. Otherwise it
 * is as long as it takes to come to its end.
 */
export async function lengthFrom(source: Source, start: number, length: Value): Promise<number> {
    if (isNumber(length) && length >= 0) {
        const after = latin(await source.read(start + length, 32));
        if (/^[\0\t\n\f\r ]*(endstream|endobj)/.test(after)) return length;
    }
    return (await positionOf(source, /(\r\n|[\r\n])?(endstream|endobj)/, start)) - start;
}

/** Goes past the end of the line that says `stream`, and tells where that is. */
function startOfLine(cursor: Cursor): number {
    const ahead = latin(cursor.bytes.subarray(cursor.at, cursor.at + 16));
    cursor.at += /^ *(\r\n|[\r\n])?/.exec(ahead)?.[0].length ?? 0;
    return cursor.at;
}

/** Where the first text is that `pattern` finds from `at` on, or else the end of the file. */
async function positionOf(source: Source, pattern: RegExp, at: number): Promise<number> {
    let tail: Bytes = new Uint8Array();
    for await (const part of source.parts(at, source.size - at)) {
        const text = latin(tail) + latin(part);
        const found = text.search(pattern);
        if (found >= 0) return at - tail.length + found;
        at += part.length;
        // What is looked for can begin in one part and end in the next.
        tail = part.slice(-16);
    }
    return source.size;
}
