// One SELECT: what it reads, which of its rows it wants, and what it makes of them.

import { allOf, inPieces, PIECE } from "../data/table.ts";
import { type Row, type Rows, weightOf } from "../data/values.ts";
import { say } from "../words.ts";
import { compile } from "./compile.ts";
import { type Condition, conditionsOf, filtered, isSteady, passing, ready } from "./conditions.ts";
import { enter, isSteadyFrom, type Joined, planFrom, rowsOf, type Tree } from "./from.ts";
import { grouped } from "./group.ts";
import { type Held, hold, keyOfSides } from "./held.ts";
import { Mistake } from "./mistake.ts";
import { isTrue } from "./numbers.ts";
import { distinct, ended, planLimits } from "./order.ts";
import { compileKey, outputsOf, valuesOf } from "./outputs.ts";
import {
    type Around,
    type Borrowed,
    type Compiled,
    type Context,
    type Gathers,
    newContext,
    newScope,
    type Plan,
    type Question,
    type Scope,
} from "./plan.ts";
import type { Expression, Order, Query, Select } from "./syntax.ts";

/** Understands a SELECT with the order and the limit of its query. */
export function planSelect(select: Select, query: Pick<Query, "order" | "limit" | "offset">, around: Around): Plan {
    const { question } = around;
    const tree = select.from && planFrom(select.from, around);
    const whole = partsOf(select, query.order, tree, around);
    const limits = planLimits(query, around);
    const borrowed = [...whole.borrowed, ...limits.borrowed];
    return {
        columns: whole.columns,
        borrowed,
        prepare(needed) {
            // What nobody needs isn't read or worked out. DISTINCT needs all columns, and so do min() and max().
            const isWhole = select.isDistinct || whole.gathers.calls.some(({ isLeading }) => isLeading);
            const wanted = isWhole ? allOf(whole.columns) : needed;
            const parts = partsOf(select, query.order, tree, around, wanted);
            const source = sourceOf(parts, borrowed.length > 0, question);
            const places = needed.map((column) => wanted.indexOf(column));
            return () => {
                // Whether it makes groups doesn't depend on which of its columns are needed.
                const rows = whole.isGrouped ? grouped(source(), parts.keys, parts.gathers, question) : source();
                const made = worked(rows, parts);
                const found = select.isDistinct ? distinct(made, whole.columns, question) : made;
                return ended(found, parts.order, limits, places, question);
            };
        },
    };
}

/** A SELECT whose expressions are ready. */
type Parts = {
    readonly columns: Plan["columns"];
    readonly borrowed: readonly Borrowed[];
    readonly isGrouped: boolean;
    readonly scope: Scope;
    readonly joined?: Joined;
    readonly where: readonly Condition[];
    readonly keys: readonly Compiled[];
    readonly gathers: Gathers;
    /** What HAVING and the values refer to: a row, or one that stands for a group. */
    readonly after: Context;
    readonly having?: Compiled;
    readonly values: readonly Compiled[];
    readonly order?: (a: Row, b: Row) => number;
};

function partsOf(
    select: Select,
    orders: readonly Order[],
    tree: Tree | undefined,
    around: Around,
    wanted?: readonly number[],
): Parts {
    const scope = newScope();
    const joined = tree && enter(tree, around, scope);
    const outputs = outputsOf(select.results, scope);
    const results = new Map<string, Expression>();
    for (const { name, named } of outputs) if (name && named) results.set(name.toLowerCase(), named);

    const where = conditionsOf(select.where, around, scope, results);
    const gathers: Gathers = { context: newContext(around, scope), calls: [] };
    const keys = select.group.map((key) => compileKey(key, outputs, { ...gathers.context, results }));
    const after = newContext(around, scope, { gathers, results });
    const { values, order } = valuesOf(outputs, wanted ?? allOf(outputs), orders, after);
    // Of all min() and max(), those in here are the last ones.
    const having = select.having && compile(select.having, after);
    const isGrouped = keys.length > 0 || gathers.calls.length > 0;
    if (select.having && !isGrouped) {
        const sentence = "HAVING needs a GROUP BY or a function such as {example}";
        throw new Mistake(select.having.at, say(sentence, { example: "count()" }));
    }

    const columns = values.slice(0, outputs.length).map((value, index) => {
        const { affinity, collation, isCollated, type, name = "" } = value;
        return { name: outputs[index].name ?? name, type, affinity, collation, isCollated };
    });
    const borrowed = [...where.map(({ context }) => context), gathers.context, after].flatMap((one) => one.borrowed);
    if (joined) borrowed.push(...borrowedOf(joined));
    return { columns, borrowed, isGrouped, scope, joined, where, keys, gathers, after, having, values, order };
}

function borrowedOf(joined: Joined): Borrowed[] {
    if (joined.kind === "place") return [...joined.place.plan.borrowed];
    const ofConditions = joined.on.flatMap(({ context }) => context.borrowed);
    return [...borrowedOf(joined.left), ...borrowedOf(joined.right), ...ofConditions];
}

/** What gives the rows of FROM for which WHERE holds. Without FROM, that is one row with nothing in it. */
function sourceOf({ scope, joined, where }: Parts, isRepeated: boolean, question: Question): () => Rows {
    if (!joined) return () => passing(inPieces([[]]), where);
    if (!isRepeated || !isSteadyFrom(joined)) return rowsOf(joined, where, scope, question);
    const rows = rowsOf(joined, where.filter(isSteady), scope, question);
    const others = where.filter((condition) => !isSteady(condition));
    return keeping(rows, others, question);
}

/**
 * The rows for a query that is answered for one row after another of the query around it. They are read only once. An
 * equality with something of the row around finds them by a key.
 */
function keeping(rows: () => Rows, where: readonly Condition[], question: Question): () => Rows {
    const equalities = where.flatMap(({ sides }) => {
        if (!sides) return [];
        const [own, other] = sides[0].uses.size ? sides : [sides[1], sides[0]];
        return own.borrowed.length === 0 && other.uses.size === 0 ? [{ own, other }] : [];
    });
    const keyOfRow = keyOfSides(equalities.map(({ own }) => own));
    const keyAround = keyOfSides(equalities.map(({ other }) => other));
    const all: Row[] = [];
    let held: Held | undefined;
    return async function* () {
        if (!held) {
            const memory = question.memory();
            for await (const piece of rows()) {
                for (const row of piece) {
                    memory.grow(weightOf(row));
                    all.push(row);
                }
            }
            held = hold(all, memory, equalities.length ? keyOfRow : undefined);
        }
        await ready(where.map(({ context }) => context));
        let found: Row[] = [];
        for (let index = held.first(keyAround([])); index >= 0; index = held.next(index)) {
            found.push(all[index]);
            if (found.length < PIECE) continue;
            await question.pause();
            yield await filtered(found, where);
            found = [];
        }
        yield await filtered(found, where);
    };
}

/** What a query makes of each row or group. */
export async function* worked(rows: Rows, { after, having, values }: Pick<Parts, "after" | "having" | "values">): Rows {
    await ready([after]);
    for await (const piece of rows) {
        const made: Row[] = [];
        for (const row of piece) {
            for (const answer of after.before) await answer(row);
            if (having && !isTrue(having.run(row))) continue;
            made.push(values.map((value) => value.run(row)));
        }
        if (made.length) yield made;
    }
}
