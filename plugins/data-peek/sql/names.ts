// Finds out what the names in a question mean.

import type { Column } from "../data/table.ts";
import { say } from "../words.ts";
import { compile } from "./compile.ts";
import { Mistake } from "./mistake.ts";
import { isNumeric } from "./numbers.ts";
import type { Compiled, Context, Place, Read, Scope } from "./plan.ts";
import type { Expression } from "./syntax.ts";

/** How many names a mistake lists. */
const LISTED = 12;

/** The number that SQLite gives each row of a table. It is a column that only its name finds. */
const ROWID: Column = { name: "rowid", type: "integer", affinity: "integer" };
const ROWID_NAMES = ["rowid", "oid", "_rowid_"];

type Named = Extract<Expression, { kind: "column" }>;

/** The column that a name means: in this query, or in one around it. */
export function columnNamed(column: Named, context: Context): Compiled {
    for (let level: Context | undefined = context; level; level = level.outer) {
        const found = columnHere(column, level);
        if (found) return level === context ? found : borrow(found, level, context);
    }
    throw unknownColumn(column, context.scope);
}

/** Takes something of the row that a query around this one is at. */
export function borrow(found: Compiled, { scope }: Context, context: Context): Compiled {
    const value = () => found.run(scope.row);
    context.borrowed.push({ value, from: scope });
    return { ...found, run: value };
}

/** The column in the tables of one query, or in its answer if this part of the query can use that. */
function columnHere(column: Named, context: Context): Compiled | undefined {
    const name = column.table === undefined ? column.name.toLowerCase() : "";
    const formula = context.scope.formulas.get(name);
    if (formula) return formula(context);
    const [found, other] = findIn(context.scope, column);
    if (other) throw severalColumns(column, found.place);
    if (found && column.table === undefined) return reading(found)(context);
    if (found) return columnAt(found.place, found.column, context);
    const result = context.results?.get(name);
    return result && compile(result, { ...context, results: undefined });
}

/** A column of one of the query's tables. From here on, the query reads it. */
export function columnAt(place: Place, column: number, { scope, uses, question }: Context): Compiled {
    uses.add(place);
    let index = place.needed.indexOf(column);
    if (index < 0) {
        index = place.needed.push(column) - 1;
        place.slots.push(scope.width);
        scope.width += 1;
    }
    const slot = place.slots[index];
    const { name, affinity, collation = "BINARY", type } = place.plan.columns[column] ?? ROWID;
    const isLong = question.hasLongNumbers && isNumeric(affinity) && affinity !== "boolean";
    return { run: (row) => row[slot], name, affinity: isLong ? "long" : affinity, collation, type };
}

export type Found = { readonly place: Place; readonly column: number };

/** What reads a column that is named without its table, or that stands for *. */
export const reading = ({ place, column }: Found): Read =>
    place.eithers.get(column) ?? ((context) => columnAt(place, column, context));

/** The columns that a name can mean. */
export function findIn(scope: Scope, { table, name }: Named): Found[] {
    return scope.places
        .filter((place) => table === undefined || isSame(place.name, table))
        .map((place) => ({ place, column: columnIn(place, name) }))
        .filter(({ place, column }) => column >= 0 && (table !== undefined || !place.hidden.has(column)));
}

/** The number of the column with this name, or -1. One that is written exactly like it goes first. */
export function columnIn({ plan: { columns, hasRowid } }: Place, name: string): number {
    const exact = columns.findIndex((column) => column.name === name);
    const index = exact >= 0 ? exact : columns.findIndex((column) => isSame(column.name, name));
    return index < 0 && hasRowid && ROWID_NAMES.includes(name.toLowerCase()) ? columns.length : index;
}

export const isSame = (name: string, other: string): boolean => name.toLowerCase() === other.toLowerCase();

export function severalColumns({ at, name }: Pick<Named, "at" | "name">, { name: table }: Place): Mistake {
    const example = `${table}.${name}`;
    return new Mistake(
        at,
        say("More than one table has “{name}”. Say which one is meant, as in {example}", { name, example }),
    );
}

function unknownColumn({ at, table, name, isQuoted }: Named, { places }: Scope): Mistake {
    if (places.length === 0) {
        return new Mistake(at, say("There is no column “{name}”, as FROM names no table", { name }));
    }
    const inTable = places.filter((place) => table === undefined || isSame(place.name, table));
    if (table !== undefined && inTable.length === 0) {
        const names = namesLike(
            table,
            places.map((place) => place.name),
        );
        return new Mistake(at, say("FROM names no “{table}”, but {names}", { table, names }));
    }
    if (isQuoted) {
        return new Mistake(
            at,
            say("There is no column “{name}”. A text stands between single quotes: '{name}'", { name }),
        );
    }
    const columns = inTable.flatMap((place) => place.plan.columns.map((column) => column.name));
    return new Mistake(
        at,
        say("There is no column “{name}”. There are {names}", {
            name,
            names: namesLike(name, columns),
            n: columns.length,
        }),
    );
}

/** Names for a mistake to list. Of many, they are those that are most like the one that wasn't found. */
export function namesLike(name: string, names: readonly string[]): string {
    if (names.length <= LISTED) return names.join(", ");
    const nearest = byLikeness(name, names).slice(0, LISTED);
    return `${nearest.map(({ other }) => other).join(", ")}, …`;
}

/** The name that somebody meant who wrote another one, if it is much like that. */
export function nameLike(name: string, names: readonly string[]): string | undefined {
    const [nearest] = byLikeness(name, names);
    return nearest && nearest.distance <= name.length / 3 ? nearest.other : undefined;
}

function byLikeness(name: string, names: readonly string[]): { other: string; distance: number }[] {
    const lower = name.toLowerCase();
    const all = names.map((other) => ({ other, distance: distanceOf(lower, other.toLowerCase()) }));
    return all.sort((a, b) => a.distance - b.distance);
}

/** How many letters have to be put in, taken out or changed to make one name of the other. */
function distanceOf(name: string, other: string): number {
    let above = [...Array(other.length + 1).keys()];
    for (const [row, letter] of [...name].entries()) {
        const line = [row + 1];
        for (let column = 0; column < other.length; column += 1) {
            const change = above[column] + (letter === other[column] ? 0 : 1);
            line.push(Math.min(change, above[column + 1] + 1, line[column] + 1));
        }
        above = line;
    }
    return above[other.length];
}
