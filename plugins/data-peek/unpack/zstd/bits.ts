// The bits of zstd's streams. Most of them are read from their end to their beginning.

import { broken } from "../../data/broken.ts";

/** Up to 24 bits that begin so many bits behind the place `start`. Before that place there are only zeros. */
export function bitsAt(bytes: Uint8Array, start: number, from: number, count: number): number {
    if (from < 0) return count + from <= 0 ? 0 : bitsAt(bytes, start, 0, count + from) << -from;
    const at = start + (from >> 3);
    const four = bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24);
    return (four >>> (from & 7)) & ((1 << count) - 1);
}

/** How many bits a stream has that is read from its end. The highest bit of its last byte only marks where it ends. */
export function lengthOfStream(bytes: Uint8Array, start: number, end: number): number {
    const last = bytes[end - 1];
    if (end <= start || !last) throw broken();
    return (end - start) * 8 - Math.clz32(last) + 23;
}
