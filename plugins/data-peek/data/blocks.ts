// Reads parts of a file. Small ones come out of blocks that are kept for a while, as those beside them are next.

import type { Item } from "glint";
import { broken } from "./broken.ts";
import type { Memory } from "./memory.ts";

/**
 * Reads so many bytes from a place in a file. They belong to all who read there, so nobody may change them. Very many
 * are read for this one alone, and then the `memory` holds them.
 */
export type Reading = (at: number, length: number, memory?: Memory) => Promise<Uint8Array>;

const BLOCK = 1 << 18;
const MOST_BLOCKS = 64;

export function readingOf(item: Item): Reading {
    const blocks = new Map<number, Promise<Uint8Array>>();

    function blockAt(number: number): Promise<Uint8Array> {
        let block = blocks.get(number);
        if (!block) {
            block = item.bytes(number * BLOCK, BLOCK);
            // Somebody has stopped this, and another one can want the same later.
            block.catch(() => blocks.delete(number));
        }
        // The one that is used now goes to the end of the row, so that the first one is the oldest.
        blocks.delete(number);
        blocks.set(number, block);
        const [oldest] = blocks.keys();
        if (blocks.size > MOST_BLOCKS) blocks.delete(oldest);
        return block;
    }

    async function apart(at: number, length: number, memory?: Memory): Promise<Uint8Array> {
        const bytes = await item.bytes(at, length);
        memory?.hold(bytes);
        return bytes;
    }

    return async (at, length, memory) => {
        const number = Math.floor(at / BLOCK);
        const start = at - number * BLOCK;
        const end = start + length;
        if (!(at >= 0 && length >= 0 && at + length <= item.size)) throw broken();
        const bytes = await (end <= BLOCK
            ? blockAt(number).then((block) => block.subarray(start, end))
            : apart(at, length, memory));
        if (bytes.length < length) throw broken();
        return bytes;
    };
}
