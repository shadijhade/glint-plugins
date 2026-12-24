// The functions of SQL that say something about all rows of a group: `count(*)`, `sum(price)`.

import type { Memory } from "../data/memory.ts";
import { doubleOf } from "../data/numbers.ts";
import { type Cell, type Key, weightOf } from "../data/values.ts";
import { addKey, LIST } from "./memory.ts";
import { converter, realOf, textOf } from "./numbers.ts";

/** Gathers what one function needs of the rows of each group. The groups go by their numbers. */
export type Gatherer = {
    /** Takes the values of a row, and says whether the result is now the value of this row. */
    readonly add: (group: number, values: Cell[]) => boolean;
    readonly result: (group: number) => Cell;
};

type Order = (first: Cell, second: Cell) => number;

type Aggregate = {
    readonly least: number;
    readonly most: number;
    readonly gather: (order: Order, memory: Memory) => Gatherer;
};

function count(): Gatherer {
    const counts: number[] = [];
    return {
        add(group, [value]) {
            // Of `count(*)` there is no value, and every row counts.
            if (value !== null) counts[group] = (counts[group] ?? 0) + 1;
            return false;
        },
        result: (group) => BigInt(counts[group] ?? 0),
    };
}

const numeric = converter({ affinity: "numeric", collation: "BINARY" });

/**
 * Adds up numbers for each group. Whole ones are added exactly. With the others it keeps what each addition loses, and
 * adds that at the end, so a million times 0.1 is 100000 (Neumaier's way, which SQLite has too).
 */
function adder() {
    const counts: number[] = [];
    const wholes: bigint[] = [];
    const reals: (number | undefined)[] = [];
    const losses: number[] = [];

    function addReal(group: number, number: number): void {
        const sum = reals[group] ?? 0;
        const next = sum + number;
        const loss = Math.abs(sum) > Math.abs(number) ? sum - next + number : number - next + sum;
        losses[group] = (losses[group] ?? 0) + loss;
        reals[group] = next;
    }

    return {
        add(group: number, cell: Cell): void {
            if (cell === null) return;
            counts[group] = (counts[group] ?? 0) + 1;
            const value = numeric(cell);
            if (typeof value === "bigint") wholes[group] = (wholes[group] ?? 0n) + value;
            else addReal(group, realOf(value));
        },
        count: (group: number) => counts[group] ?? 0,
        /** The sum, which is whole if all numbers are. */
        sum(group: number): bigint | number {
            const whole = wholes[group] ?? 0n;
            const real = reals[group];
            if (real === undefined) return whole;
            if (whole !== 0n) {
                addReal(group, Number(whole));
                wholes[group] = 0n;
            }
            const loss = losses[group];
            // Beyond the greatest number nothing is lost that could be added.
            return Number.isFinite(loss) ? (reals[group] ?? 0) + loss : (reals[group] ?? 0);
        },
    };
}

/** A function of the sum of all numbers and of how many there are. */
const ofSum = (result: (sum: bigint | number, count: number) => Cell): Aggregate => ({
    least: 1,
    most: 1,
    gather() {
        const numbers = adder();
        return {
            add(group, [value]) {
                numbers.add(group, value);
                return false;
            },
            result(group) {
                const found = result(numbers.sum(group), numbers.count(group));
                // Infinite numbers with both signs have no sum.
                return typeof found === "number" ? doubleOf(found) : found;
            },
        };
    },
});

/** The first one of all values in their order, or the last one. */
const outermost = (sign: 1 | -1): Aggregate => ({
    least: 1,
    most: 1,
    gather(order, memory) {
        const found: Cell[] = [];
        return {
            add(group, [value]) {
                const before = found[group] ?? null;
                if (value === null || (before !== null && order(value, before) * sign >= 0)) return false;
                found[group] = value;
                memory.grow(weightOf([value]) - weightOf([before]));
                return true;
            },
            result: (group) => found[group] ?? null,
        };
    },
});

function join(_: Order, memory: Memory): Gatherer {
    const texts: string[] = [];
    return {
        add(group, [value, separator = ","]) {
            if (value === null) return false;
            const before = texts[group];
            texts[group] = before === undefined ? textOf(value) : before + textOf(separator) + textOf(value);
            memory.grow(weightOf([value]));
            return false;
        },
        result: (group) => texts[group] ?? null,
    };
}

/** The number in the middle, once all are in their order. With an even number of them, it is between two. */
function median(_: Order, memory: Memory): Gatherer {
    const numbers: number[][] = [];
    return {
        add(group, [value]) {
            if (value === null) return false;
            if (!numbers[group]) memory.grow(LIST);
            (numbers[group] ??= []).push(realOf(value));
            memory.grow(8);
            return false;
        },
        result(group) {
            const sorted = Float64Array.from(numbers[group] ?? []).sort();
            const middle = sorted.length / 2;
            if (sorted.length === 0) return null;
            return doubleOf(sorted.length % 2 ? sorted[Math.floor(middle)] : (sorted[middle - 1] + sorted[middle]) / 2);
        },
    };
}

export const AGGREGATES = new Map<string, Aggregate>([
    ["count", { least: 0, most: 1, gather: count }],
    ["sum", ofSum((sum, count) => (count ? sum : null))],
    ["total", ofSum((sum) => Number(sum))],
    ["avg", ofSum((sum, count) => (count ? Number(sum) / count : null))],
    ["min", outermost(1)],
    ["max", outermost(-1)],
    ["group_concat", { least: 1, most: 2, gather: join }],
    ["string_agg", { least: 2, most: 2, gather: join }],
    ["median", { least: 1, most: 1, gather: median }],
]);

/** Passes on only the first of the values that have the same key, for each group: `count(DISTINCT city)`. */
export function onlyOnce(gatherer: Gatherer, keyFor: (values: Cell[]) => Key, memory: Memory): Gatherer {
    const seen: Set<Key>[] = [];
    return {
        add(group, values) {
            if (!seen[group]) memory.grow(LIST);
            const keys = (seen[group] ??= new Set());
            return addKey(keys, keyFor(values), memory) && gatherer.add(group, values);
        },
        result: gatherer.result,
    };
}

/** Passes the values on in an order. What they are ordered by stands behind them, from `from` on. */
export function inOrder(
    gatherer: Gatherer,
    from: number,
    order: (a: Cell[], b: Cell[]) => number,
    memory: Memory,
): Gatherer {
    const rows: Cell[][][] = [];
    return {
        add(group, values) {
            if (!rows[group]) memory.grow(LIST);
            (rows[group] ??= []).push(values);
            memory.grow(weightOf(values));
            return false;
        },
        result(group) {
            for (const values of (rows[group] ?? []).sort(order)) gatherer.add(group, values.slice(0, from));
            return gatherer.result(group);
        },
    };
}
