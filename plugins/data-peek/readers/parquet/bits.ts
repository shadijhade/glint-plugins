// Numbers that take only as many bits as they need, one right behind the other. The lowest bits come first.

import { broken } from "../../data/broken.ts";

/** Up to 32 bits that begin so many bits behind the beginning. */
export function bitsAt(bytes: Uint8Array, from: number, width: number): number {
    const at = Math.floor(from / 8);
    const shift = from % 8;
    const four = bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24);
    // Where they don't begin with a byte, the last ones can stand in a fifth.
    const bits = shift === 0 ? four : (four >>> shift) | (bytes[at + 4] << (32 - shift));
    return width === 32 ? bits >>> 0 : bits & ((1 << width) - 1);
}

/** Up to 64 bits. */
export function longBitsAt(bytes: Uint8Array, from: number, width: number): bigint {
    if (width <= 32) return BigInt(bitsAt(bytes, from, width));
    return (BigInt(bitsAt(bytes, from + 32, width - 32)) << 32n) | BigInt(bitsAt(bytes, from, 32));
}

/** A number in groups of seven bits, and where it ends. All of its bytes but the last one are above 127. */
export function groupsAt(bytes: Uint8Array, at: number): { number: bigint; end: number } {
    let number = 0n;
    for (let [index, shift] = [at, 0n]; index < bytes.length; [index, shift] = [index + 1, shift + 7n]) {
        number |= BigInt(bytes[index] & 127) << shift;
        if (bytes[index] < 128) return { number, end: index + 1 };
    }
    throw broken();
}
