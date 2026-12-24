// The conditions of WHERE and ON, each part between two ANDs for itself, so that rows are left out as early as can be.

import { compare, type Plain, type Row, type Rows } from "../data/values.ts";
import { comparingOf, compile } from "./compile.ts";
import { converter, isTrue } from "./numbers.ts";
import { type Around, type Compiled, type Context, newContext, type Place, type Scope, working } from "./plan.ts";
import type { Expression } from "./syntax.ts";

export type Condition = {
    /** What it reads, and the queries in it. */
    readonly context: Context;
    readonly holds: Compiled;
    /** The two sides if it says that they are equal. Rows can be found by that. */
    readonly sides?: readonly [Side, Side];
};

/** One side of an equality: what it reads, and its value in the way that both sides are compared. */
export type Side = Pick<Context, "uses" | "borrowed"> & { readonly value: (row: Row) => Plain };

/** The parts of a condition. */
export function conditionsOf(
    expression: Expression | undefined,
    around: Around,
    scope: Scope,
    results?: Context["results"],
): Condition[] {
    if (!expression) return [];
    const parts: Expression[] = [];
    const open = [expression];
    for (let part = open.pop(); part; part = open.pop()) {
        if (part.kind === "binary" && part.operator === "AND") open.push(part.right, part.left);
        else parts.push(part);
    }
    return parts.map((part) => {
        if (part.kind === "binary" && part.operator === "=") {
            const [left, right] = [part.left, part.right].map((side) => {
                const context = newContext(around, scope, { results });
                return { context, compiled: compile(side, context) };
            });
            return equality(left, right);
        }
        const context = newContext(around, scope, { results });
        return { context, holds: compile(part, context) };
    });
}

type Half = { readonly context: Context; readonly compiled: Compiled };

/** The condition that two expressions are equal. */
export function equality(left: Half, right: Half): Condition {
    const convert = converter(comparingOf(left.compiled, right.compiled));
    const [first, second] = [left, right].map(({ context: { uses, borrowed }, compiled: { run } }) => ({
        uses,
        borrowed,
        value: (row: Row) => convert(run(row)),
    }));
    const holds = working((row) => {
        const a = first.value(row);
        const b = second.value(row);
        if (a === null || b === null) return null;
        return compare(a, b) === 0 ? 1n : 0n;
    });
    const context: Context = {
        ...left.context,
        uses: left.context.uses.union(right.context.uses),
        borrowed: [...left.context.borrowed, ...right.context.borrowed],
        first: [...left.context.first, ...right.context.first],
        before: [...left.context.before, ...right.context.before],
    };
    const hasQueries = context.first.length > 0 || context.before.length > 0;
    return { context, holds, sides: hasQueries ? undefined : [first, second] };
}

/** Whether all that a condition reads is in these tables. */
export const isWithin = ({ context }: Condition, places: ReadonlySet<Place>): boolean =>
    context.uses.isSubsetOf(places);

/** Whether there is no query in a condition that has to be answered for each row. */
export const isQuick = ({ context }: Condition): boolean => context.before.length === 0;

/** Whether a condition says the same of a row whenever the query is answered. */
export const isSteady = ({ context }: Condition): boolean => context.borrowed.length === 0;

/** Answers the queries in expressions whose answers never change. */
export async function ready(contexts: Iterable<Context>): Promise<void> {
    for (const { first } of contexts) for (const answer of first.splice(0)) await answer();
}

/** The rows for which all conditions hold. */
export async function filtered(rows: Row[], conditions: readonly Condition[]): Promise<Row[]> {
    let kept = rows;
    for (const condition of conditions) {
        const { context, holds } = condition;
        if (isQuick(condition)) {
            kept = kept.filter((row) => isTrue(holds.run(row)));
            continue;
        }
        const passed: Row[] = [];
        for (const row of kept) {
            for (const answer of context.before) await answer(row);
            if (isTrue(holds.run(row))) passed.push(row);
        }
        kept = passed;
    }
    return kept;
}

/** Passes on the rows for which all conditions hold. */
export async function* passing(rows: Rows, conditions: readonly Condition[]): Rows {
    await ready(conditions.map(({ context }) => context));
    for await (const piece of rows) {
        const kept = await filtered(piece, conditions);
        if (kept.length) yield kept;
    }
}
