// MD5, which the older half of all servers want for a sign-in: https://www.rfc-editor.org/rfc/rfc1321. The platform has no
// such hash, as it is too weak for anything new.

import { hex } from "../bytes.ts";

/** By how many bits each step of the four rounds turns. */
const TURNS = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];

/** What each of the 64 steps adds: the first 32 bits behind the point of a sine. */
const ADDED = Array.from({ length: 64 }, (_, step) => Math.floor(Math.abs(Math.sin(step + 1)) * 2 ** 32));

/** The hash of `bytes`, in 32 hexadecimal digits. */
export function md5(bytes: Uint8Array): string {
    // A bit that is set, zeros, and how many bits there were before them.
    const padded = new DataView(new ArrayBuffer((((bytes.length + 8) >> 6) + 1) << 6));
    new Uint8Array(padded.buffer).set(bytes);
    padded.setUint8(bytes.length, 0x80);
    padded.setUint32(padded.byteLength - 8, bytes.length << 3, true);
    padded.setUint32(padded.byteLength - 4, bytes.length >>> 29, true);

    const hash = Uint32Array.of(0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476);
    for (let block = 0; block < padded.byteLength; block += 64) {
        let [a, b, c, d] = hash;
        for (let step = 0; step < 64; step += 1) {
            const { mixed, word } = mix(step, b, c, d);
            const sum = a + mixed + ADDED[step] + padded.getUint32(block + word * 4, true);
            [a, d, c, b] = [d, c, b, b + turned(sum, TURNS[((step >> 4) << 2) | (step & 3)])];
        }
        [a, b, c, d].forEach((part, at) => (hash[at] += part));
    }
    const digits = new DataView(new ArrayBuffer(16));
    hash.forEach((part, at) => digits.setUint32(at * 4, part, true));
    return hex(new Uint8Array(digits.buffer));
}

/** What a step makes of three parts of the hash, and the number of the word that it takes in. */
function mix(step: number, b: number, c: number, d: number): { mixed: number; word: number } {
    if (step < 16) return { mixed: (b & c) | (~b & d), word: step };
    if (step < 32) return { mixed: (d & b) | (~d & c), word: (5 * step + 1) % 16 };
    if (step < 48) return { mixed: b ^ c ^ d, word: (3 * step + 5) % 16 };
    return { mixed: c ^ (b | ~d), word: (7 * step) % 16 };
}

const turned = (number: number, by: number) => (number << by) | (number >>> (32 - by));
