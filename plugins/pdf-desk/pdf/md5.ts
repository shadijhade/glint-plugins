// MD5 and RC4, which are too weak for anything new. Web Crypto hasn't got them, and most locked PDFs are locked with them.

import type { Bytes } from "./bytes.ts";

/** How far each step turns its sum: four numbers for each of the four rounds. */
const TURNS = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];

/** What each step adds. */
const SINES = Array.from({ length: 64 }, (_, step) => Math.floor(Math.abs(Math.sin(step + 1)) * 2 ** 32));

export function md5(message: Bytes): Bytes {
    // Behind the message come a 1 bit, zeros, and its length in bits, so that whole blocks of 64 bytes are there.
    const padded = new Uint8Array(64 * Math.ceil((message.length + 9) / 64));
    padded.set(message);
    padded[message.length] = 0x80;
    const words = new DataView(padded.buffer);
    words.setUint32(padded.length - 8, message.length * 8, true);
    const state = Int32Array.of(0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476);
    for (let block = 0; block < padded.length; block += 64) {
        let [a, b, c, d] = state;
        for (let step = 0; step < 64; step += 1) {
            const round = step >> 4;
            const [mixed, word] = mix(round, step, b, c, d);
            const sum = a + mixed + SINES[step] + words.getInt32(block + word * 4, true);
            const turn = TURNS[round * 4 + (step % 4)];
            [a, d, c, b] = [d, c, b, (b + ((sum << turn) | ((sum | 0) >>> (32 - turn)))) | 0];
        }
        for (const [at, value] of [a, b, c, d].entries()) state[at] += value;
    }
    const hash = new DataView(new ArrayBuffer(16));
    for (const [at, value] of state.entries()) hash.setInt32(at * 4, value, true);
    return new Uint8Array(hash.buffer);
}

/** What a step makes of three of the numbers, and which word of the block it takes. */
function mix(round: number, step: number, b: number, c: number, d: number): [mixed: number, word: number] {
    switch (round) {
        case 0:
            return [(b & c) | (~b & d), step];
        case 1:
            return [(d & b) | (~d & c), (5 * step + 1) % 16];
        case 2:
            return [b ^ c ^ d, (3 * step + 5) % 16];
        default:
            return [c ^ (b | ~d), (7 * step) % 16];
    }
}

/** Locks or opens bytes with `key`: both are the same. The next bytes go on where the last ones ended. */
export function rc4(key: Bytes): (bytes: Bytes) => Bytes {
    const state = Uint8Array.from({ length: 256 }, (_, at) => at);
    const swap = (one: number, other: number) => {
        const held = state[one];
        state[one] = state[other];
        state[other] = held;
    };
    for (let at = 0, other = 0; at < 256; at += 1) {
        other = (other + state[at] + key[at % key.length]) & 255;
        swap(at, other);
    }
    let [at, other] = [0, 0];
    return (bytes) =>
        bytes.map((byte) => {
            at = (at + 1) & 255;
            other = (other + state[at]) & 255;
            swap(at, other);
            return byte ^ state[(state[at] + state[other]) & 255];
        });
}
