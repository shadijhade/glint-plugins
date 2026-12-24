// Unpacks Zstandard, by its frames and their blocks. The checksum at the end of a frame isn't looked at.

import type { Reading } from "../../data/blocks.ts";
import { broken } from "../../data/broken.ts";
import { viewOf } from "../../data/bytes.ts";
import { add, type Coming, type Output } from "../output.ts";
import { type Code, readLiterals } from "./literals.ts";
import { runSequences, type Tables } from "./sequences.ts";

const MAGIC = 0xfd2fb528;

/** The sixteen signs of frames that say something else, and are to be passed over. */
const isOther = (magic: number) => magic >= 0x184d2a50 && magic <= 0x184d2a5f;

/** How many bytes a block becomes at most. */
const MOST_IN_BLOCK = 1 << 17;

export async function* unpackZstd(read: Reading, output: Output, size: number): AsyncGenerator<Coming, void> {
    for (let at = 0; at < size;) {
        const view = viewOf(await read(at, 8));
        const magic = view.getUint32(0, true);
        if (isOther(magic)) at += 8 + view.getUint32(4, true);
        else if (magic === MAGIC) at = yield* readFrame(read, at + 4, output);
        else throw broken();
    }
}

/** Reads a frame, and gives where it ends. */
async function* readFrame(read: Reading, start: number, output: Output): AsyncGenerator<Coming, number> {
    const [flags, width] = await read(start, 2);
    const isSingle = (flags & 0x20) !== 0;
    const hasChecksum = (flags & 0x04) !== 0;
    const dictionary = start + (isSingle ? 1 : 2);
    const idBytes = [0, 1, 2, 4][flags & 0x03];
    const sizeBytes = [isSingle ? 1 : 0, 2, 4, 8][flags >> 6];
    // Without the dictionary that it was packed with, a frame can't be read. The number 0 means none.
    if ((await read(dictionary, idBytes)).some((byte) => byte !== 0)) throw broken();
    // The width has three bits behind the point. Without one, a block can repeat whatever stands before it in the
    // frame.
    const reach = isSingle ? Infinity : 2 ** (10 + (width >> 3)) * (1 + (width & 7) / 8);
    const coming = { reach, most: MOST_IN_BLOCK };

    let code: Code | undefined;
    let tables: Tables | undefined;
    const backs = [1, 4, 8];
    for (let at = dictionary + idBytes + sizeBytes; ;) {
        const [first, second, third] = await read(at, 3);
        const head = first | (second << 8) | (third << 16);
        const isLast = (head & 1) === 1;
        const kind = (head >> 1) & 3;
        const size = head >> 3;
        yield coming;
        const block = await read(at + 3, kind === 1 ? 1 : size);
        at += 3 + block.length;
        switch (kind) {
            case 0:
                add(output, block, 0, size);
                break;
            case 1:
                add(output, new Uint8Array(size).fill(block[0]), 0, size);
                break;
            case 2: {
                const literals = readLiterals(block, 0, code);
                ({ code } = literals);
                tables = runSequences(block, literals.end, literals.literals, backs, tables, output);
                break;
            }
            default:
                throw broken();
        }
        if (isLast) return at + (hasChecksum ? 4 : 0);
    }
}
