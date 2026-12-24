// A query with all that can stand around its SELECTs: WITH, and UNION and the like.

import { allOf, type Column } from "../data/table.ts";
import type { Key, Rows } from "../data/values.ts";
import { say } from "../words.ts";
import { addKey } from "./memory.ts";
import { Mistake } from "./mistake.ts";
import { isSame, namesLike } from "./names.ts";
import { isNumeric } from "./numbers.ts";
import { distinct, ended, keyer, orderBy, planLimits } from "./order.ts";
import { placeOf } from "./outputs.ts";
import type { Around, Plan, Question } from "./plan.ts";
import { planRecursive, refersTo } from "./recursion.ts";
import { planSelect } from "./select.ts";
import type { Named, Order, Query, Select, Union } from "./syntax.ts";

export function planQuery(query: Query, around: Around): Plan {
    const inside = withNames(query, around);
    return query.more.length ? planUnion(query, inside) : planSelect(query.first, query, inside);
}

/** Adds the queries of WITH to those that have a name. Each can use the ones that stand before it. */
export function withNames(query: Query, around: Around): Around {
    const named = new Map(around.named);
    const inside = { ...around, named };
    for (const one of query.with) {
        const plan = refersTo(one.query, one.name) ? planRecursive(one, inside) : planQuery(one.query, inside);
        named.set(one.name.toLowerCase(), { ...plan, columns: renamed(plan.columns, one) });
    }
    return inside;
}

/** Columns by other names, for `WITH totals (customer, total) AS …`. */
export function renamed(columns: readonly Column[], named: Omit<Named, "query">): readonly Column[] {
    const { at, name, columns: names } = named;
    if (!names) return columns;
    if (names.length === columns.length) return columns.map((column, index) => ({ ...column, name: names[index] }));
    throw new Mistake(
        at,
        say("“{name}” names another number of columns than its SELECT has, which is {n}", {
            name,
            n: columns.length,
        }),
    );
}

/** Understands several SELECTs that are put together. */
function planUnion({ first, more, order, ...limit }: Query, around: Around): Plan {
    const { question } = around;
    const plans = [first, ...more.map(({ select }) => select)].map((select) =>
        planSelect(select, { order: [] }, around),
    );
    const { length } = plans[0].columns;
    for (const [index, { select }] of more.entries()) checkWidth(select, plans[index + 1], length);
    const columns = plans[0].columns.map((_, index) => together(plans.map((plan) => plan.columns[index])));
    const places = order.map((one) => columnMeant(one, columns));
    const limits = planLimits(limit, around);
    // Where nothing is compared, the columns that nobody needs can be left out.
    const areAllKept = more.every(({ how }) => how === "UNION ALL");
    return {
        columns,
        borrowed: [...plans.flatMap((plan) => plan.borrowed), ...limits.borrowed],
        prepare(needed) {
            const wanted = areAllKept ? [...new Set([...needed, ...places])] : allOf(columns);
            const [start, ...rest] = plans.map((plan) => plan.prepare(wanted));
            const placeOfColumn = (column: number) => wanted.indexOf(column);
            const ordered = places.map((place) => columns[place]);
            const compare = order.length ? orderBy(order, ordered, places.map(placeOfColumn)) : undefined;
            return () => {
                const all = rest.reduce(
                    (rows, next, index) => put(more[index].how, rows, next(), columns, question),
                    start(),
                );
                return ended(all, compare, limits, needed.map(placeOfColumn), question);
            };
        },
    };
}

/**
 * The column that has the values of several. Those that have a type say how it is compared, if they are of one kind,
 * and the first one that has a collation says that.
 */
function together(columns: readonly Column[]): Column {
    const affinities = columns.map(({ affinity }) => affinity).filter((affinity) => affinity !== "none");
    const kinds = new Set(affinities.map((affinity) => (isNumeric(affinity) ? "numeric" : affinity)));
    const affinity = kinds.size > 1 ? "blob" : (affinities[0] ?? "none");
    return { ...columns[0], affinity, collation: columns.find(({ collation }) => collation)?.collation };
}

/** SELECTs that are put together have the same number of columns. */
export function checkWidth({ at }: Select, { columns: { length: n } }: Plan, first: number): void {
    if (n === first) return;
    throw new Mistake(at, say("This SELECT has {n} columns, and the first one has {first}", { n, first }));
}

/** Behind UNION, ORDER BY takes only the names and the numbers of columns. */
function columnMeant({ value }: Order, columns: readonly Column[]): number {
    const place = placeOf(value, columns.length);
    if (place !== undefined) return place;
    const index = value.kind === "column" ? columns.findIndex(({ name }) => isSame(name, value.name)) : -1;
    if (index >= 0) return index;
    const names = namesLike(
        "",
        columns.map(({ name }) => name),
    );
    throw new Mistake(
        value.at,
        say("Behind UNION, ORDER BY takes a column of the answer. There are {names}", { names, n: columns.length }),
    );
}

/** Puts the rows of two SELECTs together. Only UNION ALL keeps those that are there twice. */
async function* put(how: Union, first: Rows, second: Rows, columns: readonly Column[], question: Question): Rows {
    if (how === "UNION ALL") {
        yield* first;
        yield* second;
        return;
    }
    if (how === "UNION") {
        yield* distinct(put("UNION ALL", first, second, columns, question), columns, question);
        return;
    }
    const keyFor = keyer(columns);
    const keys = new Set<Key>();
    const memory = question.memory();
    try {
        for await (const piece of second) for (const row of piece) addKey(keys, keyFor(row), memory);
        for await (const piece of distinct(first, columns, question)) {
            yield piece.filter((row) => keys.has(keyFor(row)) === (how === "INTERSECT"));
        }
    } finally {
        memory.clear();
    }
}
