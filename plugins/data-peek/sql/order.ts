// What a query does with its rows at the end: puts them in order, leaves out doubles, and takes only some.

import type { Memory } from "../data/memory.ts";
import { allOf, inPieces, PIECE } from "../data/table.ts";
import { type Cell, compare, type Key, keyOfAll, type Plain, type Row, type Rows, weightOf } from "../data/values.ts";
import { say } from "../words.ts";
import { compile } from "./compile.ts";
import { ready } from "./conditions.ts";
import { addKey } from "./memory.ts";
import { converter } from "./numbers.ts";
import { type Around, type Compiled, newContext, newScope, type Question } from "./plan.ts";
import type { Order, Query } from "./syntax.ts";

/** How many rows are sorted at once. What is longer is put together of such parts, and can be stopped in between. */
const PART = 1 << 16;

/** About how many bytes a row takes in the lists that it goes through while it is sorted. */
const SORTED = 24;

/** How many bytes of rows can come before those are left out that aren't among the first ones. */
const LEAST_ROOM = 1 << 24;

type Compare = (a: Row, b: Row) => number;

/** The order of rows by the values that stand in them from `from` on, one for each of the `orders`. */
export function orderOf(orders: readonly Omit<Order, "value">[], values: readonly Compiled[], from: number): Compare {
    return orderBy(
        orders,
        values,
        allOf(orders).map((index) => from + index),
    );
}

/** The order of rows by the values at some places in them. */
export function orderBy(
    orders: readonly Omit<Order, "value">[],
    values: readonly Pick<Compiled, "collation">[],
    places: readonly number[],
): Compare {
    const comparisons = orders.map(({ isDescending, nulls }, index) => {
        const { collation = "BINARY" } = values[index];
        const convert = converter({ affinity: "none", collation });
        const sign = isDescending ? -1 : 1;
        // Without another word, what is missing counts as less than all else.
        const signOfNull = nulls ? (nulls === "first" ? 1 : -1) : sign;
        const order = (a: Plain, b: Plain) => compare(a, b) * (a === null || b === null ? signOfNull : sign);
        return (a: Row, b: Row) => order(convert(a[places[index]]), convert(b[places[index]]));
    });
    return (a, b) => {
        for (const comparison of comparisons) {
            const order = comparison(a, b);
            if (order !== 0) return order;
        }
        return 0;
    };
}

/**
 * Puts rows in order. When only the first ones are wanted, `most` says how many, and it keeps few others on the way.
 */
async function* sorted(rows: Rows, order: Compare, most: number, question: Question): Rows {
    const memory = question.memory();
    try {
        let kept: Row[] = [];
        let room = LEAST_ROOM;
        for await (const piece of rows) {
            for (const row of piece) {
                memory.grow(weightOf(row));
                kept.push(row);
            }
            const isLittle = kept.length <= 2 * most + PIECE && memory.size() <= room;
            if (isLittle || kept.length <= most) continue;
            kept = kept.sort(order).slice(0, most);
            memory.clear();
            for (const row of kept) memory.grow(weightOf(row));
            room = 2 * memory.size() + LEAST_ROOM;
        }
        yield* inPieces((await sort(kept, order, question, memory)).slice(0, most));
    } finally {
        memory.clear();
    }
}

/** Sorts rows of any number. Rows that are equal in the order stay as they were. */
export async function sort(rows: Row[], order: Compare, { pause }: Question, memory: Memory): Promise<Row[]> {
    memory.grow(rows.length * SORTED);
    let parts: Row[][] = [];
    for (let at = 0; at < rows.length; at += PART) {
        parts.push(rows.slice(at, at + PART).sort(order));
        await pause();
    }
    while (parts.length > 1) {
        const merged: Row[][] = [];
        for (let at = 0; at < parts.length; at += 2) {
            merged.push(at + 1 < parts.length ? await merge(parts[at], parts[at + 1], order, pause) : parts[at]);
        }
        parts = merged;
    }
    return parts[0] ?? [];
}

async function merge(first: Row[], second: Row[], order: Compare, pause: Question["pause"]): Promise<Row[]> {
    const both: Row[] = [];
    let a = 0;
    let b = 0;
    while (a < first.length && b < second.length) {
        both.push(order(first[a], second[b]) <= 0 ? first[a++] : second[b++]);
        if (both.length % PART === 0) await pause();
    }
    for (; a < first.length; a += 1) both.push(first[a]);
    for (; b < second.length; b += 1) both.push(second[b]);
    return both;
}

/** Passes on only the first of rows that are equal. */
export async function* distinct(rows: Rows, columns: readonly Pick<Compiled, "collation">[], question: Question): Rows {
    const memory = question.memory();
    const isNew = firstOnly(columns, memory);
    try {
        for await (const piece of rows) {
            const found = piece.filter(isNew);
            if (found.length) yield found;
        }
    } finally {
        memory.clear();
    }
}

/** Says of one row after another whether none before was equal to it, by what the columns take for equal. */
export function firstOnly(columns: readonly Pick<Compiled, "collation">[], memory: Memory): (row: Row) => boolean {
    const keyFor = keyer(columns);
    const seen = new Set<Key>();
    return (row) => addKey(seen, keyFor(row), memory);
}

/** Gives the key of rows by as many of their values as there are columns. */
export function keyer(columns: readonly Pick<Compiled, "collation">[]): (row: readonly Cell[]) => Key {
    const converts = columns.map(({ collation = "BINARY" }) => converter({ affinity: "none", collation }));
    return (row) => keyOfAll(converts.map((convert, index) => convert(row[index])));
}

/** How many rows LIMIT and OFFSET want. That can depend on a query in them. */
export function planLimits({ limit, offset }: Pick<Query, "limit" | "offset">, around: Around) {
    const context = newContext(around, newScope());
    const [most, skipped] = [limit, offset].map((expression) => expression && compile(expression, context));
    return {
        borrowed: context.borrowed,
        async get(): Promise<{ offset: number; limit: number }> {
            await ready([context]);
            for (const answer of context.before) await answer([]);
            const limit = most ? wholeNumber(most.run([])) : Infinity;
            const offset = skipped ? wholeNumber(skipped.run([])) : 0;
            // Less than nothing means all, as in SQLite.
            return { offset: Math.max(offset, 0), limit: limit < 0 ? Infinity : limit };
        },
    };
}

function wholeNumber(cell: Cell): number {
    const value = converter({ affinity: "integer", collation: "BINARY" })(cell);
    if (typeof value === "bigint" || Number.isInteger(value)) return Number(value);
    throw new Error(say("LIMIT and OFFSET take whole numbers"));
}

/** The end of a query: its rows in their order, as many as LIMIT wants, and of each the values at some places. */
export async function* ended(
    rows: Rows,
    order: Compare | undefined,
    limits: ReturnType<typeof planLimits>,
    places: readonly number[],
    question: Question,
): Rows {
    const { offset, limit } = await limits.get();
    let toSkip = offset;
    let toGive = limit;
    if (toGive === 0) return;
    for await (const piece of order ? sorted(rows, order, offset + limit, question) : rows) {
        const from = Math.min(toSkip, piece.length);
        toSkip -= from;
        const part = piece.slice(from, from + toGive);
        toGive -= part.length;
        if (part.length) yield part.map((row) => places.map((place) => row[place]));
        if (toGive === 0) return;
    }
}
