// The bytes of a zstd block that repeat nothing. They stand together at its beginning, mostly in a Huffman code.

import { broken } from "../../data/broken.ts";
import { bitsAt, lengthOfStream } from "./bits.ts";
import { readStates } from "./states.ts";

/** What the next bits mean, as many as the longest code has: a byte, and above it how many of the bits are its own. */
export type Code = { readonly longest: number; readonly entries: Uint16Array };

type Literals = { readonly literals: Uint8Array; readonly code?: Code; readonly end: number };

/** Reads them, and gives where the block goes on. The code of the block before can be used once more. */
export function readLiterals(bytes: Uint8Array, start: number, before: Code | undefined): Literals {
    const kind = bytes[start] & 3;
    const format = (bytes[start] >> 2) & 3;
    if (kind < 2) return readPlain(bytes, start, kind === 1, format, before);

    const [headSize, width] = [
        [3, 10],
        [3, 10],
        [4, 14],
        [5, 18],
    ][format];
    const size = bitsAt(bytes, start, 4, width);
    const packed = bitsAt(bytes, start, 4 + width, width);
    let at = start + headSize;
    const end = at + packed;
    let code = before;
    if (kind === 2) ({ code, end: at } = readCode(bytes, at));
    if (!code || end > bytes.length) throw broken();

    const literals = new Uint8Array(size);
    if (format === 0) {
        decode(code, bytes, at, end, literals);
        return { literals, code, end };
    }
    // There are four streams, so that a processor can read them at the same time. First come the lengths of three.
    const part = Math.ceil(size / 4);
    let from = at + 6;
    for (let index = 0; index < 4; index += 1) {
        const to = index < 3 ? from + bitsAt(bytes, at + index * 2, 0, 16) : end;
        if (to > end || part * 3 > size) throw broken();
        decode(code, bytes, from, to, literals.subarray(index * part, index < 3 ? (index + 1) * part : size));
        from = to;
    }
    return { literals, code, end };
}

/** Literals as they are, or a single one that comes again and again. */
function readPlain(bytes: Uint8Array, start: number, isRepeated: boolean, format: number, code?: Code): Literals {
    const [headSize, first, width] = format === 1 ? [2, 4, 12] : format === 3 ? [3, 4, 20] : [1, 3, 5];
    const size = bitsAt(bytes, start, first, width);
    const at = start + headSize;
    const end = at + (isRepeated ? 1 : size);
    if (end > bytes.length) throw broken();
    return { literals: isRepeated ? new Uint8Array(size).fill(bytes[at]) : bytes.subarray(at, end), code, end };
}

function decode({ longest, entries }: Code, bytes: Uint8Array, start: number, end: number, into: Uint8Array): void {
    let left = lengthOfStream(bytes, start, end);
    for (let at = 0; at < into.length; at += 1) {
        const entry = entries[bitsAt(bytes, start, left - longest, longest)];
        into[at] = entry;
        left -= entry >> 8;
    }
    if (left !== 0) throw broken();
}

/** Reads how long the code of each byte is, as weights: one more is half as long a way through the table. */
function readCode(bytes: Uint8Array, start: number): { code: Code; end: number } {
    const head = bytes[start];
    const isPlain = head > 127;
    const end = start + 1 + (isPlain ? Math.ceil((head - 127) / 2) : head);
    if (end > bytes.length) throw broken();
    const weights = isPlain
        ? Array.from(
              { length: head - 127 },
              (_, index) => (bytes[start + 1 + (index >> 1)] >> (index % 2 ? 0 : 4)) & 15,
          )
        : unpackWeights(bytes, start + 1, end);
    return { code: codeOf(weights), end };
}

/** Weights that are packed themselves. Two states take turns, and the stream ends when the next one lacks bits. */
function unpackWeights(bytes: Uint8Array, start: number, end: number): number[] {
    const { states, end: from } = readStates(bytes, start, 6, 13);
    let left = lengthOfStream(bytes, from, end);
    const next = (count: number) => {
        left -= count;
        return bitsAt(bytes, from, left, count);
    };
    const weights: number[] = [];
    let [now, other] = [next(states.log), next(states.log)];
    while (weights.length < 255) {
        weights.push(states.symbols[now]);
        now = states.bases[now] + next(states.widths[now]);
        [now, other] = [other, now];
        if (left >= 0) continue;
        weights.push(states.symbols[now]);
        return weights;
    }
    throw broken();
}

function codeOf(weights: readonly number[]): Code {
    // What is left of the table belongs to the last byte. Its weight isn't written.
    const filled = weights.reduce((sum, weight) => sum + (weight ? 2 ** (weight - 1) : 0), 0);
    const longest = 32 - Math.clz32(filled);
    const last = Math.log2(2 ** longest - filled) + 1;
    if (filled === 0 || longest > 11 || !Number.isInteger(last)) throw broken();
    const all = [...weights, last];
    const entries = new Uint16Array(1 << longest);
    let at = 0;
    for (let weight = 1; weight <= longest; weight += 1) {
        for (const [byte, own] of all.entries()) {
            if (own !== weight) continue;
            entries.fill(((longest + 1 - weight) << 8) | byte, at, at + (1 << (weight - 1)));
            at += 1 << (weight - 1);
        }
    }
    return { longest, entries };
}
