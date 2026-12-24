// Whole numbers as the differences between them, and texts by such numbers.

import { broken } from "../../data/broken.ts";
import { cut } from "../../data/bytes.ts";
import { groupsAt, longBitsAt } from "./bits.ts";
import type { Taking } from "./runs.ts";

/** Some differences: the bit at which they begin, how many bits each takes, and what is to be added to all of them. */
type Part = { readonly from: number; readonly width: number; readonly least: bigint };

/** The numbers, which are worked out as they are taken, and where the bytes go on behind all of them. */
type Deltas = { readonly take: Taking<bigint>; readonly end: number };

/** Numbers as differences. Their sums have so many bits, and what is above them is lost. */
export function deltasOf(bytes: Uint8Array, start: number, bits: 32 | 64): Deltas {
    const head = readerAt(bytes, start);
    const [inBlock, parts, count] = [Number(head.next()), Number(head.next()), Number(head.next())];
    const inPart = inBlock / parts;
    const first = head.signed();

    /** Each block has its own least difference, and each of its parts its own number of bits for what is above it. */
    function* partsFrom(begin: number): Generator<Part, number> {
        let at = begin;
        for (let left = count - 1; left > 0;) {
            const reader = readerAt(bytes, at);
            const least = reader.signed();
            const from = reader.at();
            const widths = cut(bytes, from, from + parts);
            at = from + parts;
            for (const width of widths) {
                // Parts behind the last number have a width all the same, but no bytes.
                if (left <= 0) break;
                yield { from: at * 8, width, least };
                at += (inPart * width) / 8;
                left -= inPart;
            }
        }
        if (at > bytes.length) throw broken();
        return at;
    }

    return {
        take: takerOf(bytes, partsFrom(head.at()), { first, count, inPart, bits }),
        end: endOf(partsFrom(head.at())),
    };
}

type Head = { readonly first: bigint; readonly count: number; readonly inPart: number; readonly bits: 32 | 64 };

function takerOf(bytes: Uint8Array, parts: Iterator<Part>, { first, count, inPart, bits }: Head): Taking<bigint> {
    let taken = 0;
    let last = first;
    let part: Part = { from: 0, width: 0, least: 0n };
    return (wanted) => {
        if (taken + wanted > count) throw broken();
        return Array.from({ length: wanted }, () => {
            taken += 1;
            if (taken === 1) return last;
            // The first number stands before all parts.
            const place = (taken - 2) % inPart;
            if (place === 0) part = parts.next().value;
            const above = longBitsAt(bytes, part.from + place * part.width, part.width);
            last = BigInt.asIntN(bits, last + part.least + above);
            return last;
        });
    };
}

/** Goes through all parts to the end of the last one. */
function endOf(parts: Iterator<Part, number>): number {
    for (;;) {
        const { value, done } = parts.next();
        if (done) return value;
    }
}

/** Reads numbers in groups of seven bits from a place on. */
function readerAt(bytes: Uint8Array, start: number) {
    let at = start;
    const next = () => {
        const { number, end } = groupsAt(bytes, at);
        at = end;
        return number;
    };
    return {
        next,
        /** The numbers 0, 1, 2, 3 and 4 stand for 0, -1, 1, -2 and 2. */
        signed() {
            const number = next();
            return number & 1n ? -(number >> 1n) - 1n : number >> 1n;
        },
        at: () => at,
    };
}

/** Texts one behind the other, with all of their lengths before them. */
export function byLengths(bytes: Uint8Array, start = 0): Taking<Uint8Array> {
    const lengths = deltasOf(bytes, start, 32);
    let at = lengths.end;
    return (count) =>
        Array.from(lengths.take(count), (length) => {
            const from = at;
            at += Number(length);
            return cut(bytes, from, at);
        });
}

/** Texts without what they have in common with the beginning of the one before them. */
export function byBeginnings(bytes: Uint8Array): Taking<Uint8Array> {
    const kept = deltasOf(bytes, 0, 32);
    const endings = byLengths(bytes, kept.end);
    let before = new Uint8Array(0);
    return (count) => {
        const lengths = kept.take(count);
        return Array.from(endings(count), (ending, index) => {
            const beginning = cut(before, 0, Number(lengths[index]));
            before = new Uint8Array(beginning.length + ending.length);
            before.set(beginning);
            before.set(ending, beginning.length);
            return before;
        });
    };
}
