// Where the decoders put what they unpack.

import type { Reading } from "../data/blocks.ts";
import { broken } from "../data/broken.ts";
import { cut } from "../data/bytes.ts";

/** Bytes, and where in them the next ones go. */
export type Output = { bytes: Uint8Array<ArrayBuffer>; at: number };

/**
 * What is known of a block before it is unpacked: how far back it can repeat something, and how long it gets at most.
 */
export type Coming = { readonly reach: number; readonly most: number };

/**
 * Unpacks bytes that are packed in blocks. `read` gives the packed ones, and `size` is how many there are. It pauses
 * before each block, so that whoever takes the output can make room for it.
 */
export type Unpacking = (read: Reading, output: Output, size: number) => AsyncGenerator<Coming, void>;

/** How many bytes one of them becomes at most: ZSTD can say with four that the same one comes 128 KB long. */
const MOST = 2 ** 15;

/** Room for so many bytes that the packed ones become. */
export function outputOf(size: number, packed: Uint8Array): Output {
    // A broken file can ask for more than there is memory.
    if (size > packed.length * MOST) throw broken();
    return { bytes: new Uint8Array(size), at: 0 };
}

/** Puts bytes at the end as they are. */
export function add(output: Output, from: Uint8Array, start: number, length: number): void {
    const { bytes, at } = output;
    // A length that is cut off is NaN, and nothing holds for that.
    if (!(start + length <= from.length && at + length <= bytes.length)) throw broken();
    if (length > 32) bytes.set(from.subarray(start, start + length), at);
    else for (let index = 0; index < length; index += 1) bytes[at + index] = from[start + index];
    output.at += length;
}

/**
 * Puts bytes at the end that stood there before, so many bytes back. There can be more of them than that: then what has
 * just been written comes again.
 */
export function repeat(output: Output, back: number, length: number): void {
    const { bytes, at } = output;
    // So it is with a way back that is cut off.
    if (!(back >= 1 && back <= at && at + length <= bytes.length)) throw broken();
    if (length > 32 && back >= length) bytes.copyWithin(at, at - back, at - back + length);
    else for (let index = at; index < at + length; index += 1) bytes[index] = bytes[index - back];
    output.at += length;
}

/** The bytes, once all of them are there. */
export function whole({ bytes, at }: Output): Uint8Array<ArrayBuffer> {
    if (at !== bytes.length) throw broken();
    return bytes;
}

/** Unpacks all blocks at once, which become so many bytes. */
export async function unpackAll(unpack: Unpacking, packed: Uint8Array, size: number): Promise<Uint8Array<ArrayBuffer>> {
    const output = outputOf(size, packed);
    const blocks = unpack(async (at, length) => cut(packed, at, at + length), output, packed.length);
    // There is room for all of them already.
    while (!(await blocks.next()).done);
    return whole(output);
}
