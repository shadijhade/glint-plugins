// Reads a photo here and there. What it says of itself is mostly in its first bytes, so not much of a file is read.

import type { Item } from "glint";
import { latin, type Bytes } from "./bytes.ts";

/** A file, or a part of one. */
export interface Source {
    /** Where it begins in the file. */
    readonly start: number;
    readonly size: number;
    /** `length` bytes from `at` on, or as many as there are. */
    read(at: number, length: number): Promise<Bytes>;
}

/** How much is read at once, and how many of these blocks are kept for each file. */
const BLOCK = 64 << 10;
const MOST_BLOCKS = 16;

/** How much is read at once of what is looked through from one end to the other. */
export const PART = 1 << 20;

export function sourceOf(item: Item): Source {
    const blocks = new Map<number, Promise<Bytes>>();

    function block(number: number): Promise<Bytes> {
        const known = blocks.get(number);
        if (known) return known;
        const [oldest] = blocks.keys();
        if (blocks.size === MOST_BLOCKS) blocks.delete(oldest);
        const reading = item.bytes(number * BLOCK, BLOCK);
        blocks.set(number, reading);
        return reading;
    }

    async function read(at: number, length: number): Promise<Bytes> {
        const end = Math.min(at + length, item.size);
        if (!(at >= 0 && at < end)) return new Uint8Array();
        const first = Math.floor(at / BLOCK);
        if (first !== Math.floor((end - 1) / BLOCK)) return item.bytes(at, end - at);
        return (await block(first)).subarray(at - first * BLOCK, end - first * BLOCK);
    }

    return { start: 0, size: item.size, read };
}

/** The part of a source from `at` on, with `length` bytes, or as many as there are. */
export function partOf(source: Source, at: number, length = Infinity): Source {
    const size = Math.max(0, Math.min(length, source.size - at));
    const read = (from: number, count: number) => source.read(at + from, Math.min(count, size - from));
    return { start: source.start + at, size, read };
}

/** Whether something in a source looks like this. It has at most 16 letters. */
export async function hasText(source: Source, wanted: RegExp): Promise<boolean> {
    for (let at = 0; at < source.size; at += PART) {
        // One can begin in this part and end in the next.
        if (wanted.test(latin(await source.read(at, PART + 16)))) return true;
    }
    return false;
}
