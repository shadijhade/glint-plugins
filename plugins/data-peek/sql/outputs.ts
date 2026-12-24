// The columns of an answer: those that SELECT says, and what GROUP BY and ORDER BY mean by their names and numbers.

import type { Collation } from "../data/table.ts";
import type { Row } from "../data/values.ts";
import { say } from "../words.ts";
import { compile } from "./compile.ts";
import { Mistake } from "./mistake.ts";
import { columnAt, isSame } from "./names.ts";
import { orderBy } from "./order.ts";
import type { Compiled, Context, Scope } from "./plan.ts";
import type { Expression, Order, Result } from "./syntax.ts";

type Output = {
    /** Its name, if that isn't the one of the column that it is. */
    readonly name?: string;
    /** What it is worked out of, if it has a name that other parts of the query can use. */
    readonly named?: Expression;
    readonly compile: (context: Context) => Compiled;
};

export function outputsOf(results: readonly Result[], scope: Scope): Output[] {
    return results.flatMap((result): Output[] => {
        if (result.kind === "all") return allColumns(result, scope);
        const { value, name, isNamed } = result;
        return [
            {
                name: isNamed || value.kind !== "column" ? name : undefined,
                named: isNamed ? value : undefined,
                compile: (context) => compile(value, context),
            },
        ];
    });
}

/** The columns that * stands for, or `orders.*`. */
function allColumns({ at, table }: Extract<Result, { kind: "all" }>, { places, merged }: Scope): Output[] {
    const wanted = places.filter((place) => table === undefined || isSame(place.name, table));
    if (wanted.length === 0) {
        if (table === undefined) throw new Mistake(at, say("* stands for the columns of a table, and FROM names none"));
        throw new Mistake(at, say("FROM names no “{table}”", { table }));
    }
    return wanted.flatMap((place) =>
        place.plan.columns.flatMap(({ name }, column): Output[] => {
            if (table !== undefined) return [{ compile: (context) => columnAt(place, column, context) }];
            if (place.doubles.has(column)) return [];
            return [{ compile: merged.get(name.toLowerCase()) ?? ((context) => columnAt(place, column, context)) }];
        }),
    );
}

/** What a part of GROUP BY groups by. A number means the column that has it. */
export function compileKey(key: Expression, outputs: readonly Output[], context: Context): Compiled {
    const place = placeOf(key, outputs.length);
    return place === undefined ? compile(key, context) : outputs[place].compile(context);
}

/** The column that a number means: 1 is the first. */
export function placeOf({ at, ...key }: Expression, count: number): number | undefined {
    if (key.kind !== "value" || typeof key.value !== "bigint") return undefined;
    if (key.value >= 1n && key.value <= count) return Number(key.value) - 1;
    throw new Mistake(
        at,
        say("{number} means the column with this number, and there are {n}", {
            number: String(key.value),
            n: count,
        }),
    );
}

/**
 * What a query makes of each row: the columns that are wanted, and behind them what its order needs besides. The order
 * is that of such rows.
 */
export function valuesOf(
    outputs: readonly Output[],
    wanted: readonly number[],
    orders: readonly Order[],
    context: Context,
): { values: Compiled[]; order?: (a: Row, b: Row) => number } {
    const places = [...wanted];
    const values = wanted.map((output) => outputs[output].compile(context));
    const extras: Compiled[] = [];
    const terms = orders.map((order) => {
        const { value, collation } = withoutCollation(order.value);
        const output = outputMeant(value, outputs);
        if (output === undefined) return { compiled: compile(order.value, context), collation, place: -1 };
        if (!places.includes(output)) {
            places.push(output);
            values.push(outputs[output].compile(context));
        }
        const place = places.indexOf(output);
        return { compiled: values[place], collation, place };
    });
    const ordered = terms.map(({ compiled, collation, place }) => ({
        collation: collation ?? compiled.collation,
        place: place < 0 ? values.length + extras.push(compiled) - 1 : place,
    }));
    if (orders.length === 0) return { values };
    const order = orderBy(
        orders,
        ordered,
        ordered.map(({ place }) => place),
    );
    return { values: [...values, ...extras], order };
}

function withoutCollation(value: Expression): { value: Expression; collation?: Collation } {
    return value.kind === "collate" ? { value: value.of, collation: value.collation } : { value };
}

/** The column that ORDER BY means by a number, or by a name that AS has given it. */
function outputMeant(value: Expression, outputs: readonly Output[]): number | undefined {
    const place = placeOf(value, outputs.length);
    if (place !== undefined || value.kind !== "column" || value.table !== undefined) return place;
    const index = outputs.findIndex(({ name, named }) => named && name !== undefined && isSame(name, value.name));
    return index < 0 ? undefined : index;
}
