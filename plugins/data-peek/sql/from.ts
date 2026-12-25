// FROM: which tables a query reads, and how they are joined.

import { inPieces } from "../data/table.ts";
import type { Cell, Row, Rows } from "../data/values.ts";
import { say } from "../words.ts";
import { compile } from "./compile.ts";
import { type Condition, conditionsOf, equality, filtered, isSteady, isWithin, passing, ready } from "./conditions.ts";
import { join } from "./join.ts";
import { Mistake } from "./mistake.ts";
import { columnIn, type Found, reading, severalColumns } from "./names.ts";
import {
    type Around,
    newContext,
    newPlace,
    newScope,
    type Place,
    type Plan,
    type Question,
    type Read,
    type Scope,
} from "./plan.ts";
import { planQuery } from "./query.ts";
import type { Expression, From, Given, JoinKind } from "./syntax.ts";

/** The tables of FROM as they are joined, before a query says which of their columns it reads. */
export type Tree =
    | { readonly kind: "table"; readonly name: string; readonly plan: Plan }
    | {
          readonly kind: "join";
          readonly at: number;
          readonly how: JoinKind;
          readonly left: Tree;
          readonly right: Tree;
          readonly on?: Expression;
          readonly using: readonly string[];
          readonly isNatural: boolean;
      };

export function planFrom(from: From, around: Around): Tree {
    switch (from.kind) {
        case "query":
            return { kind: "table", name: from.alias ?? "", plan: planQuery(from.query, around) };
        case "join": {
            const { at, how, on, using = [], isNatural } = from;
            const [left, right] = [planFrom(from.left, around), planFrom(from.right, around)];
            return { kind: "join", at, how, left, right, on, using, isNatural };
        }
        case "table": {
            const { at, file, name, alias = name } = from;
            const named = file === undefined ? around.named.get(name.toLowerCase()) : undefined;
            return { kind: "table", name: alias, plan: named ?? around.question.planOf(at, name, file) };
        }
        case "values":
            return { kind: "table", name: "", plan: planValues(from.rows, around) };
    }
}

/** Understands the rows of VALUES. */
function planValues(rows: readonly Given[], around: Around): Plan {
    const width = rows[0].values.length;
    const context = newContext(around, newScope());
    const compiled = rows.map(({ at, values }) => {
        const { length: n } = values;
        if (n === width) return values.map((value) => compile(value, context));
        throw new Mistake(at, say("There are {n} values here, and {first} in the first brackets", { n, first: width }));
    });
    const columns = compiled[0].map(({ run: _, ...value }, index) => ({ ...value, name: `column${index + 1}` }));
    return {
        columns,
        borrowed: context.borrowed,
        prepare: (needed) =>
            async function* () {
                await ready([context]);
                for (const answer of context.before) await answer([]);
                yield* inPieces(compiled.map((row) => needed.map((column) => row[column].run([]))));
            },
    };
}

/** The tables of FROM in the scope of a query, with what joins them. */
export type Joined = { readonly places: ReadonlySet<Place> } & (
    | { readonly kind: "place"; readonly place: Place }
    | {
          readonly kind: "join";
          readonly how: JoinKind;
          readonly left: Joined;
          readonly right: Joined;
          readonly on: readonly Condition[];
      }
);

/** Puts the tables into a scope, so that expressions find their columns. */
export function enter(tree: Tree, around: Around, scope: Scope): Joined {
    if (tree.kind === "table") {
        const place = newPlace(tree.name, tree.plan);
        scope.places.push(place);
        return { kind: "place", place, places: new Set([place]) };
    }
    const { at, how } = tree;
    // What stands in brackets doesn't know the tables before them.
    const before = scope.places.splice(0);
    const left = enter(tree.left, around, scope);
    const right = enter(tree.right, around, scope);
    const places = left.places.union(right.places);
    const on = tree.on ? conditionsOf(tree.on, around, scope) : [];
    if (!on.every((condition) => isWithin(condition, places))) {
        throw new Mistake(at, say("ON can use only the tables that it joins"));
    }
    const using = tree.isNatural ? commonNames(left, right, at) : tree.using;
    for (const name of using) {
        // A row that only the right side has shows the value of that side.
        const isEither = how === "right" || how === "full";
        const sides = makeOne(columnOn(left, name, at), columnOn(right, name, at), isEither).map((read) => {
            const context = newContext(around, scope);
            return { context, compiled: read(context) };
        });
        on.push(equality(sides[0], sides[1]));
        // Several tables in brackets can have a column with this name.
        for (const place of right.places) place.hidden.add(columnIn(place, name));
    }
    scope.places.unshift(...before);
    return { kind: "join", how, left, right, on, places };
}

/** The names of columns that both sides have. One that a side has twice counts once, but not both can have it twice. */
function commonNames(left: Joined, right: Joined, at: number): string[] {
    const [columns, others] = [left, right].map(({ places }) => {
        const all = [...places].flatMap(({ plan, doubles }) => plan.columns.filter((_, index) => !doubles.has(index)));
        return Map.groupBy(all, ({ name }) => name.toLowerCase());
    });
    return [...columns].flatMap(([key, [{ name }, second]]) => {
        const [found, another] = others.get(key) ?? [];
        if (second && another) throw severalColumns({ at, name }, columnOn(left, name, at).place);
        return found ? [name] : [];
    });
}

/** Makes one of two columns with the same name, and gives what reads each of them. */
function makeOne(one: Found, other: Found, isEither: boolean): [Read, Read] {
    // Each of them can stand for two already, in a join before this one or in brackets.
    const [first, second] = [reading(one), reading(other)];
    other.place.doubles.add(other.column);
    if (isEither) {
        one.place.eithers.set(one.column, (context) => {
            const [a, b] = [first(context), second(context)];
            return { ...a, run: (row) => a.run(row) ?? b.run(row) };
        });
    }
    return [first, second];
}

function columnOn({ places }: Joined, name: string, at: number): Found {
    for (const place of places) {
        const column = columnIn(place, name);
        if (column >= 0 && !place.doubles.has(column)) return { place, column };
    }
    throw new Mistake(at, say("USING wants a column “{name}” on both sides", { name }));
}

/** Whether a FROM gives the same rows whenever the query is answered. */
export function isSteadyFrom(joined: Joined): boolean {
    if (joined.kind === "place") return joined.place.plan.borrowed.length === 0;
    return isSteadyFrom(joined.left) && isSteadyFrom(joined.right) && joined.on.every(isSteady);
}

/** What gives the rows of the joined tables for which the conditions hold. */
export function rowsOf(joined: Joined, where: readonly Condition[], scope: Scope, question: Question): () => Rows {
    if (joined.kind === "place") return scan(joined.place, where, scope);
    const { how, left, right } = joined;
    const { toLeft, toRight, between, after } = placed(joined, where);
    const rows = join(
        how,
        { places: left.places, rows: rowsOf(left, toLeft, scope, question) },
        { places: right.places, rows: rowsOf(right, toRight, scope, question) },
        between,
        question,
    );
    return after.length ? () => passing(rows(), after) : rows;
}

/** Shares out conditions to where they can be looked at first: on a side of the join, in it, or only after it. */
function placed({ how, left, right, on }: Extract<Joined, { kind: "join" }>, where: readonly Condition[]) {
    const [toLeft, toRight, between, after]: Condition[][] = [[], [], [], []];
    // What an outer join lacks on one side it fills with nothing, and WHERE looks at that too.
    for (const condition of where) {
        if ((how === "inner" || how === "left") && isWithin(condition, left.places)) toLeft.push(condition);
        else if ((how === "inner" || how === "right") && isWithin(condition, right.places)) toRight.push(condition);
        else (how === "inner" ? between : after).push(condition);
    }
    // A row that ON has nothing for still stays on the side that keeps all.
    for (const condition of on) {
        if ((how === "inner" || how === "right") && isWithin(condition, left.places)) toLeft.push(condition);
        else if ((how === "inner" || how === "left") && isWithin(condition, right.places)) toRight.push(condition);
        else between.push(condition);
    }
    return { toLeft, toRight, between, after };
}

/** Reads a table, and leaves out at once what the conditions don't want. */
function scan({ plan, needed, slots }: Place, where: readonly Condition[], scope: Scope): () => Rows {
    const rows = plan.prepare(needed);
    const spread = (values: Row): Row => {
        const row: Cell[] = Array(scope.width).fill(null);
        for (const [index, slot] of slots.entries()) row[slot] = values[index];
        return row;
    };
    // The values of a table that stands alone are in their places already.
    const isAlone = needed.length === scope.width;
    return async function* () {
        await ready(where.map(({ context }) => context));
        for await (const piece of rows()) {
            const kept = await filtered(isAlone ? piece : piece.map(spread), where);
            if (kept.length) yield kept;
        }
    };
}
