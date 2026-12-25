// Bytes, as all kinds of servers need them.

import type { Item } from "glint";
import type { Done } from "./remote.ts";

/** All `parts`, one after another. */
export function joined(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
    const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let at = 0;
    for (const part of parts) {
        all.set(part, at);
        at += part.length;
    }
    return all;
}

/** Bytes as hexadecimal digits. */
export const hex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

/** What comes in `parts` of any size, in pieces of `length` bytes. Only the last one can be shorter. */
export async function* inPieces(
    parts: AsyncIterable<Uint8Array>,
    length: number,
): AsyncIterableIterator<{ at: number; piece: Uint8Array<ArrayBuffer> }> {
    let at = 0;
    let held: Uint8Array[] = [];
    let has = 0;
    for await (let part of parts) {
        while (has + part.length >= length) {
            const rest = length - has;
            yield { at, piece: joined([...held, part.subarray(0, rest)]) };
            at += length;
            part = part.subarray(rest);
            held = [];
            has = 0;
        }
        if (part.length) held.push(part);
        has += part.length;
    }
    if (has) yield { at, piece: joined(held) };
}

/** What comes in `parts`, while `sent` hears how many bytes have gone on. */
export async function* counted(parts: AsyncIterable<Uint8Array>, sent: Done): AsyncIterableIterator<Uint8Array> {
    for await (const part of parts) {
        yield part;
        await sent(part.length);
    }
}

/** How many bytes come in `parts`, if `file` has the same ones from `at` on. Nothing as soon as one is another. */
export async function sameIn(
    file: Pick<Item, "bytes">,
    parts: AsyncIterable<Uint8Array>,
    at = 0,
): Promise<number | undefined> {
    let count = 0;
    for await (const there of parts) {
        const here = await file.bytes(at + count, there.length);
        if (!areSame(here, there)) return undefined;
        count += there.length;
    }
    return count;
}

function areSame(one: Uint8Array, other: Uint8Array): boolean {
    let at = 0;
    while (at < one.length && one[at] === other[at]) at += 1;
    return at === one.length && at === other.length;
}
