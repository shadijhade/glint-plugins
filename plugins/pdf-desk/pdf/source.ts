// Reads a file here and there without having all of it in memory: a PDF says at its end where its parts are.

import type { Item } from "glint";
import type { Bytes } from "./bytes.ts";
import { remembering } from "./memory.ts";

/** A file, or what there is of it from a place on. */
export interface Source {
    readonly size: number;
    /** `length` bytes from `at` on, or as many as there are. */
    read(at: number, length: number): Promise<Bytes>;
    /** The same bytes one part after another, for more of them than should be in memory at once. */
    parts(at: number, length: number): AsyncIterable<Bytes>;
}

/** How much is read at once, and how many of these blocks are kept. */
const BLOCK = 256 << 10;
const MOST_BLOCKS = 64;

/** How many bytes come in one part. */
export const PART = 1 << 20;

/** Reads `item`. What it calls 0 is where the file `starts`, for one with something else before it. */
export function sourceOf(item: Item, starts = 0): Source {
    const size = item.size - starts;
    const block = remembering(MOST_BLOCKS, (number: number) => item.bytes(starts + number * BLOCK, BLOCK));

    async function read(at: number, length: number): Promise<Bytes> {
        const end = Math.min(at + length, size);
        if (!(at >= 0 && at < end)) return new Uint8Array();
        const first = Math.floor(at / BLOCK);
        const last = Math.floor((end - 1) / BLOCK);
        if (first === last) return (await block(first)).subarray(at - first * BLOCK, end - first * BLOCK);
        return item.bytes(starts + at, end - at);
    }

    async function* parts(at: number, length: number): AsyncGenerator<Bytes> {
        const end = at + length;
        for (; at < end; at += PART) yield await read(at, Math.min(PART, end - at));
    }

    return { size, read, parts };
}

/** The same for bytes that are in memory. */
export function sourceOfBytes(bytes: Bytes): Source {
    const read = async (at: number, length: number) => bytes.subarray(at, at + length);
    async function* parts(at: number, length: number) {
        yield bytes.subarray(at, at + length);
    }
    return { size: bytes.length, read, parts };
}
