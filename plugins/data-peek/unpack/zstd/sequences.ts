// The sequences of a zstd block: how many literals come next, and what is repeated behind them.

import { broken } from "../../data/broken.ts";
import { add, type Output, repeat } from "../output.ts";
import { bitsAt, lengthOfStream } from "./bits.ts";
import { readStates, type States, statesOf, statesOfOne } from "./states.ts";

/** The tables of a block, which the next one can use again: for lengths of literals, for ways back, and for repeats. */
export type Tables = readonly [literals: States, back: States, repeats: States];

/** A number that is a `base` and some more bits. */
type Range = { readonly base: number; readonly bits: number };

/** The ranges that follow one another without a gap, from the numbers of bits that they have. */
function rangesOf(first: number, bits: readonly number[]): Range[] {
    let base = first;
    return bits.map((width) => {
        const range = { base, bits: width };
        base += 2 ** width;
        return range;
    });
}

const none = (count: number): number[] => Array(count).fill(0);

const LITERALS = rangesOf(0, [...none(16), 1, 1, 1, 1, 2, 2, 3, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
const REPEATS = rangesOf(3, [...none(32), 1, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);

/** What the format allows and presumes of the three tables. */
const KINDS = [
    {
        mostLog: 9,
        mostSymbols: 36,
        usual: statesOf(
            [
                4, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 2, 1, 1, 1, 1, 1, -1, -1,
                -1, -1,
            ],
            6,
        ),
    },
    {
        mostLog: 8,
        mostSymbols: 32,
        usual: statesOf([1, 1, 1, 1, 1, 1, 2, 2, 2, ...Array(15).fill(1), ...Array(5).fill(-1)], 5),
    },
    {
        mostLog: 9,
        mostSymbols: 53,
        usual: statesOf([1, 4, 3, 2, 2, 2, 2, 2, 2, ...Array(37).fill(1), ...Array(7).fill(-1)], 6),
    },
];

/** Reads the sequences, and puts out what they say. `backs` has the last three ways back, the newest first. */
export function runSequences(
    bytes: Uint8Array,
    start: number,
    literals: Uint8Array,
    backs: number[],
    before: Tables | undefined,
    output: Output,
): Tables | undefined {
    const { count, at } = readCount(bytes, start);
    if (count === 0) {
        add(output, literals, 0, literals.length);
        return before;
    }
    const { tables, end } = readTables(bytes, at, before);
    const [forLiterals, forBack, forRepeats] = tables;
    let left = lengthOfStream(bytes, end, bytes.length);
    const next = (width: number): number => {
        if (width > 24) return next(width - 16) * 65536 + next(16);
        left -= width;
        return bitsAt(bytes, end, left, width);
    };
    let [ofLiterals, ofBack, ofRepeats] = tables.map(({ log }) => next(log));
    let used = 0;
    for (let index = 0; index < count; index += 1) {
        const width = forBack.symbols[ofBack];
        const way = 2 ** width + next(width);
        const repeats = REPEATS[forRepeats.symbols[ofRepeats]];
        const length = repeats.base + next(repeats.bits);
        const plain = LITERALS[forLiterals.symbols[ofLiterals]];
        const fresh = plain.base + next(plain.bits);

        add(output, literals, used, fresh);
        used += fresh;
        repeat(output, wayBack(way, fresh === 0, backs), length);

        if (index === count - 1) break;
        ofLiterals = forLiterals.bases[ofLiterals] + next(forLiterals.widths[ofLiterals]);
        ofRepeats = forRepeats.bases[ofRepeats] + next(forRepeats.widths[ofRepeats]);
        ofBack = forBack.bases[ofBack] + next(forBack.widths[ofBack]);
    }
    if (left !== 0) throw broken();
    add(output, literals, used, literals.length - used);
    return tables;
}

/**
 * How far back it goes. The values 1 to 3 mean one of the last ways, or without literals before it the one after that.
 */
function wayBack(value: number, isBare: boolean, backs: number[]): number {
    if (value > 3) {
        backs.unshift(value - 3);
        backs.pop();
        return value - 3;
    }
    const index = value - 1 + (isBare ? 1 : 0);
    const back = index < 3 ? backs[index] : backs[0] - 1;
    backs.splice(Math.min(index, 2), 1);
    backs.unshift(back);
    return back;
}

function readCount(bytes: Uint8Array, start: number): { count: number; at: number } {
    const first = bytes[start];
    if (first === undefined) throw broken();
    if (first < 128) return { count: first, at: start + 1 };
    if (first < 255) return { count: (first - 128) * 256 + bytes[start + 1], at: start + 2 };
    return { count: bytes[start + 1] + bytes[start + 2] * 256 + 0x7f00, at: start + 3 };
}

function readTables(bytes: Uint8Array, start: number, before: Tables | undefined): { tables: Tables; end: number } {
    const modes = bytes[start];
    let end = start + 1;
    const [literals, back, repeats] = KINDS.map(({ mostLog, mostSymbols, usual }, index): States => {
        switch ((modes >> (6 - index * 2)) & 3) {
            case 0:
                return usual;
            case 1:
                end += 1;
                if (!(bytes[end - 1] < mostSymbols)) throw broken();
                return statesOfOne(bytes[end - 1]);
            case 2: {
                const read = readStates(bytes, end, mostLog, mostSymbols);
                ({ end } = read);
                return read.states;
            }
            default:
                if (!before) throw broken();
                return before[index];
        }
    });
    return { tables: [literals, back, repeats], end };
}
