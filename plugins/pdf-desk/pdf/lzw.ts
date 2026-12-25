// LZW, which packs the streams of PDFs from before 1996, and those of a few programs since.

import type { Bytes } from "./bytes.ts";

/** The codes that are no byte: one forgets all that was seen, one says that nothing more comes, and the rest are texts. */
const [CLEAR, END, FIRST] = [256, 257, 258];

const MOST_CODES = 4096;

/**
 * Unpacks `bytes`, up to `most` of them. Each code but the first gives a new one its meaning: the text of the code before
 * it, and one byte more. A code has more bits once they are needed, or `early`: that many codes before.
 */
export function lzwUnpacked(bytes: Bytes, early: number, most: number): Bytes {
    let plain = new Uint8Array(Math.min(bytes.length * 4, most) + MOST_CODES);
    let have = 0;
    // Each text has stood in `plain` before: where that was, and how long it is.
    const starts = new Uint32Array(MOST_CODES);
    const lengths = new Uint32Array(MOST_CODES).fill(1, 0, CLEAR);
    let [next, width, before] = [FIRST, 9, 0];
    for (let bit = 0; bit + width <= bytes.length * 8 && have < most;) {
        const code = bitsAt(bytes, bit, width);
        bit += width;
        if (code === END) break;
        if (code === CLEAR) {
            [next, width, before] = [FIRST, 9, 0];
            continue;
        }
        if (before && next < MOST_CODES) {
            starts[next] = have - before;
            lengths[next] = before + 1;
            next += 1;
        }
        // Only broken data has a code that means nothing yet.
        if (code >= next) break;
        // No text is longer than there are codes.
        const length = lengths[code];
        if (have + length > plain.length) plain = grown(plain, Math.min(plain.length * 2, most) + MOST_CODES);
        // One after another: the last byte of the newest text is the first that is written here.
        if (code < CLEAR) plain[have] = code;
        else for (let at = 0; at < length; at += 1) plain[have + at] = plain[starts[code] + at];
        have += length;
        before = length;
        while (next + early >= 1 << width && width < 12) width += 1;
    }
    return plain.subarray(0, have);
}

/** The number that the `width` bits from `at` on are. They are in three bytes at most. */
function bitsAt(bytes: Bytes, at: number, width: number): number {
    const first = at >> 3;
    const three = (bytes[first] << 16) | ((bytes[first + 1] ?? 0) << 8) | (bytes[first + 2] ?? 0);
    return (three >> (24 - (at & 7) - width)) & ((1 << width) - 1);
}

function grown(bytes: Bytes, size: number): Bytes {
    const larger = new Uint8Array(size);
    larger.set(bytes);
    return larger;
}
