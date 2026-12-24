// Writes the values of a Parquet page in each of the ways that the format has for them.

import { type Bytes, groups, joined, lowFirst, packed, utf8 } from "./bytes.ts";

export type Raw = boolean | number | bigint | string | Uint8Array;

/** Values as they are, by the number of their physical type. */
export function plain(kind: number, values: readonly Raw[]): Bytes {
    if (kind === 0) return packed(values.map(Number), 1);
    return joined(values.map((value) => bytesOf(kind, value)));
}

function bytesOf(kind: number, value: Raw): Uint8Array {
    switch (kind) {
        case 1:
            return lowFirst(Number(value), 4);
        case 2:
            return lowFirst(BigInt(String(value)), 8);
        case 4:
            return new Uint8Array(Float32Array.of(Number(value)).buffer);
        case 5:
            return new Uint8Array(Float64Array.of(Number(value)).buffer);
        case 6: {
            const bytes = contentOf(value);
            return joined([lowFirst(bytes.length, 4), bytes]);
        }
        default:
            return contentOf(value);
    }
}

const contentOf = (value: Raw): Uint8Array => (value instanceof Uint8Array ? value : utf8(String(value)));

/** Small numbers in runs: eight or more equal ones as one of them, and all others in groups of eight. */
export function runs(numbers: readonly number[], width: number): Bytes {
    const parts: (Uint8Array | number[])[] = [];
    let others: number[] = [];
    const endGroups = () => {
        if (!others.length) return;
        const count = Math.ceil(others.length / 8);
        while (others.length < count * 8) others.push(0);
        parts.push(groups(count * 2 + 1), packed(others, width));
        others = [];
    };
    for (let at = 0; at < numbers.length;) {
        let end = at + 1;
        while (end < numbers.length && numbers[end] === numbers[at]) end += 1;
        if (end - at >= 8 && others.length % 8 === 0) {
            endGroups();
            parts.push(groups((end - at) * 2), lowFirst(numbers[at], Math.ceil(width / 8)));
            at = end;
        } else {
            others.push(numbers[at]);
            at += 1;
        }
    }
    endGroups();
    return joined(parts);
}

const signed = (number: bigint): number[] => groups(BigInt.asUintN(64, (number << 1n) ^ (number >> 63n)));

/** Whole numbers as the differences between them, in blocks of 128 with four parts. */
function deltas(numbers: readonly bigint[]): Bytes {
    const parts: (Uint8Array | number[])[] = [groups(128), groups(4), groups(numbers.length), signed(numbers[0] ?? 0n)];
    const steps = numbers.slice(1).map((number, index) => BigInt.asIntN(64, number - numbers[index]));
    for (let at = 0; at < steps.length; at += 128) {
        const block = steps.slice(at, at + 128);
        const least = block.reduce((a, b) => (a < b ? a : b));
        const rest = block.map((step) => BigInt.asUintN(64, step - least));
        const four = [0, 32, 64, 96].map((from) => rest.slice(from, from + 32));
        const widths = four.map((part) =>
            Math.max(0, ...part.map((number) => (number ? number.toString(2).length : 0))),
        );
        parts.push(signed(least), widths);
        for (const [index, part] of four.entries()) {
            // A part is always whole, but behind the last number there is none.
            if (part.length) parts.push(packed([...part, ...Array(32 - part.length).fill(0)], widths[index]));
        }
    }
    return joined(parts);
}

/** All lengths first, and then the texts one behind the other. */
function byLengths(values: readonly Raw[]): Bytes {
    const contents = values.map(contentOf);
    return joined([deltas(contents.map(({ length }) => BigInt(length))), ...contents]);
}

/** What each text has in common with the beginning of the one before it, and then all endings. */
function byBeginnings(values: readonly Raw[]): Bytes {
    const contents = values.map(contentOf);
    const kept = contents.map((content, index) => {
        const before = contents[index - 1] ?? [];
        let length = 0;
        while (length < Math.min(before.length, content.length) && before[length] === content[length]) length += 1;
        return length;
    });
    return joined([
        deltas(kept.map(BigInt)),
        byLengths(contents.map((content, index) => content.subarray(kept[index]))),
    ]);
}

/** All first bytes of the values, then all second ones, and so on. */
function split(kind: number, values: readonly Raw[]): Bytes {
    const contents = values.map((value) => bytesOf(kind, value));
    const width = contents[0]?.length ?? 0;
    return joined(Array.from({ length: width }, (_, byte) => contents.map((content) => content[byte])));
}

/** The values in a way that has a number in the format. */
export function written(way: number, kind: number, values: readonly Raw[]): Bytes {
    switch (way) {
        case 3: {
            const bytes = runs(values.map(Number), 1);
            return joined([lowFirst(bytes.length, 4), bytes]);
        }
        case 5:
            return deltas(values.map((value) => BigInt(String(value))));
        case 6:
            return byLengths(values);
        case 7:
            return byBeginnings(values);
        case 9:
            return split(kind, values);
        default:
            return plain(kind, values);
    }
}
