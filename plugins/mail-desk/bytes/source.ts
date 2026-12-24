// Where bytes are read from: a file, of which only some parts are wanted, or something that is in memory already.

import type { Item } from "glint";
import { type Bytes, joined } from "./bytes.ts";

export interface Source {
    readonly size: number;
    /** The bytes from `at` on. At the end there are fewer of them than the `length`. */
    readonly read: (at: number, length: number) => Promise<Bytes>;
}

export const sourceOf = (bytes: Bytes): Source => ({
    size: bytes.length,
    read: (at, length) => Promise.resolve(bytes.subarray(at, at + length)),
});

const BLOCK = 2 ** 16;

/**
 * A file that is read in blocks, which are kept. What is wanted of a message from Outlook are hundreds of small parts,
 * and most of them are close together.
 */
export function sourceIn(item: Item): Source {
    const blocks = new Map<number, Promise<Bytes>>();
    const blockAt = (number: number): Promise<Bytes> => {
        const block = blocks.get(number) ?? item.bytes(number * BLOCK, BLOCK);
        blocks.set(number, block);
        return block;
    };
    const read = async (at: number, length: number): Promise<Bytes> => {
        const first = Math.floor(at / BLOCK);
        const from = at - first * BLOCK;
        if (length > BLOCK) return item.bytes(at, length);
        if (from + length <= BLOCK) return (await blockAt(first)).subarray(from, from + length);
        const both = await Promise.all([blockAt(first), blockAt(first + 1)]);
        return joined(both).subarray(from, from + length);
    };
    return { size: item.size, read };
}
