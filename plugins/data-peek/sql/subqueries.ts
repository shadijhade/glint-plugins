// The queries that stand in an expression: `price > (SELECT avg(price) FROM orders)`.

import type { Memory } from "../data/memory.ts";
import { type Cell, type Key, keyOf, keyOfAll, type Plain, type Row, type Rows } from "../data/values.ts";
import { say } from "../words.ts";
import { addKey } from "./memory.ts";
import { Mistake } from "./mistake.ts";
import type { Context, Plan } from "./plan.ts";
import { planQuery } from "./query.ts";
import type { Query } from "./syntax.ts";

/** How many answers of a query are remembered, and how many bytes they may take. */
const MOST_ANSWERS = 10_000;
const MOST_BYTES = 1 << 24;

/** Understands a query in an expression. Some places want one that has only so many `columns`. */
export function planInside(query: Query, context: Context, columns?: number): Plan {
    const planned = planQuery(query, { ...context, outer: context });
    context.borrowed.push(...planned.borrowed.filter(({ from }) => from !== context.scope));
    const n = planned.columns.length;
    if (columns === undefined || columns === n) return planned;
    throw new Mistake(query.at, say("This SELECT stands for one value, and it has {n} columns", { n }));
}

/**
 * Has a query answered before the expression is worked out that it stands in: once if its answer is always the same,
 * and else for each row that gives it other values than those before. What comes of this gives the answer for the row.
 */
export function answerTo<Answer>(
    { borrowed, prepare }: Plan,
    columns: readonly number[],
    { scope, first, before, question }: Context,
    read: (rows: Rows, memory: Memory) => Promise<Answer>,
): () => Answer {
    const known = new Map<Key, Answer>();
    const memory = question.memory();
    let answer: (() => Rows) | undefined;
    let last: Key = null;
    async function find(row: Row): Promise<void> {
        scope.row = row;
        const values = borrowed.map(({ value }) => value());
        // 1 and 1.0 are the same as keys, but not in all that a query can ask.
        last = `${keyOfAll(values)}/${values.map((value) => typeof value)}`;
        if (known.has(last)) return;
        // Not before, as the query around it is understood more than once, and then not each of them is answered.
        answer ??= prepare(columns);
        const found = await read(answer(), memory);
        if (known.size === MOST_ANSWERS || (known.size > 0 && memory.size() > MOST_BYTES)) {
            known.clear();
            memory.clear();
        }
        known.set(last, found);
    }
    if (borrowed.length === 0) first.push(() => find([]));
    else before.push(find);
    return () => {
        const found = known.get(last);
        if (found === undefined) throw new TypeError("A query in an expression wasn't answered before it");
        return found;
    };
}

/** The values that IN looks among. `hasNull` says that one is missing, so that nobody knows whether it is there. */
export type Among = { readonly keys: ReadonlySet<Key>; readonly hasNull: boolean };

/** The values in the only column of rows. */
export async function amongOf(rows: Rows, convert: (cell: Cell) => Plain, memory: Memory): Promise<Among> {
    const keys = new Set<Key>();
    for await (const piece of rows) {
        for (const row of piece) {
            addKey(keys, keyOf(convert(row[0])), memory);
        }
    }
    return { keys, hasNull: keys.has(null) };
}
