// Unpacks LZ4: single blocks and those of Hadoop, as Parquet has them, and the frames of Arrow.

import type { Reading } from "../data/blocks.ts";
import { broken } from "../data/broken.ts";
import { viewOf } from "../data/bytes.ts";
import { add, type Coming, type Output, outputOf, repeat, unpackAll, whole } from "./output.ts";

export function unpackLz4(bytes: Uint8Array, size: number): Uint8Array<ArrayBuffer> {
    const output = outputOf(size, bytes);
    readBlock(bytes, output);
    return whole(output);
}

/**
 * What Parquet called LZ4 at first. Each program took that in its own way: Hadoop and Spark write blocks with their
 * sizes, and others a frame or a single block. Read as a size, the beginning of a single one is far too great.
 */
export async function unpackOldLz4(bytes: Uint8Array, size: number): Promise<Uint8Array<ArrayBuffer>> {
    if (bytes.length < 8) return unpackLz4(bytes, size);
    const view = viewOf(bytes);
    if (view.getUint32(0, true) === MAGIC) return unpackAll(unpackLz4Frame, bytes, size);
    return view.getUint32(0) > size ? unpackLz4(bytes, size) : unpackHadoopLz4(bytes, size);
}

/** Each block says how long it gets. It consists of one or more parts, and each of these says how many bytes it has. */
function unpackHadoopLz4(bytes: Uint8Array, size: number): Uint8Array<ArrayBuffer> {
    const view = viewOf(bytes);
    const output = outputOf(size, bytes);
    for (let at = 0; at < bytes.length;) {
        const end = output.at + view.getUint32(at);
        at += 4;
        while (output.at < end) {
            const length = view.getUint32(at);
            readBlock(bytes.subarray(at + 4, at + 4 + length), output);
            at += 4 + length;
        }
    }
    return whole(output);
}

/** What a frame begins with, and how long a block in it is if it is as it was. */
const MAGIC = 0x184d2204;
const IS_PLAIN = 0x80000000;

/** The ways back have two bytes, also those that lead to a block before. */
const REACH = 1 << 16;

export async function* unpackLz4Frame(read: Reading, output: Output): AsyncGenerator<Coming, void> {
    const head = await read(0, 6);
    if (viewOf(head).getUint32(0, true) !== MAGIC) throw broken();
    const [flags, lengths] = head.subarray(4);
    const hasChecksums = (flags & 0x10) !== 0;
    const hasSize = (flags & 0x08) !== 0;
    const hasDictionary = (flags & 0x01) !== 0;
    if (hasDictionary) throw broken();
    // The number 4 means 64 KB, 5 means 256 KB, and so on up to 7.
    const coming = { reach: REACH, most: 2 ** (8 + 2 * ((lengths >> 4) & 7)) };
    for (let at = hasSize ? 15 : 7; ;) {
        const start = viewOf(await read(at, 4)).getUint32(0, true);
        at += 4;
        if (start === 0) return;
        yield coming;
        const length = start % IS_PLAIN;
        const block = await read(at, length);
        if (start >= IS_PLAIN) add(output, block, 0, length);
        else readBlock(block, output);
        at += length + (hasChecksums ? 4 : 0);
    }
}

function readBlock(bytes: Uint8Array, output: Output): void {
    let at = 0;
    /** A length whose first four bits stand in the token. If they are all set, bytes follow that are added to it. */
    const lengthFrom = (bits: number) => {
        let length = bits;
        if (bits < 15) return length;
        for (;;) {
            const more = bytes[at];
            at += 1;
            if (more === undefined) throw broken();
            length += more;
            if (more < 255) return length;
        }
    };
    while (at < bytes.length) {
        const token = bytes[at];
        at += 1;
        const plain = lengthFrom(token >> 4);
        add(output, bytes, at, plain);
        at += plain;
        // The last sequence has nothing to repeat.
        if (at === bytes.length) return;
        const back = bytes[at] + bytes[at + 1] * 256;
        at += 2;
        repeat(output, back, lengthFrom(token & 15) + 4);
    }
}
