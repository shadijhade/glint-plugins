// What the parts of the engine tell one another: how a query is made ready, and what its expressions can refer to.

import type { Memory } from "../data/memory.ts";
import type { Affinity, Collation, Column } from "../data/table.ts";
import type { Cell, Row, Rows } from "../data/values.ts";
import type { Gatherer } from "./aggregates.ts";
import type { Expression } from "./syntax.ts";

/** What all queries of one question share. */
export type Question = {
    /** The table or the view with this name. It throws a `Mistake` if there is none. */
    readonly planOf: (at: number, name: string, file?: string) => Plan;
    /** Whether whole numbers in the files can be longer than those of SQL. Then so can those in the question. */
    readonly hasLongNumbers: boolean;
    /** For each part of the question that keeps something in memory. */
    readonly memory: () => Memory;
    /** Lets the person stop the question. It is awaited wherever something can take long. */
    readonly pause: () => Promise<void>;
};

/** What a query has around it. */
export type Around = {
    readonly question: Question;
    /** The queries that WITH has given a name, by that name in small letters. */
    readonly named: ReadonlyMap<string, Plan>;
    /** The expression that the query stands in, if it does. */
    readonly outer?: Context;
};

/** A query that is understood. */
export type Plan = {
    readonly columns: readonly (Column & Pick<Compiled, "isCollated">)[];
    readonly hasRowid?: boolean;
    /** What it takes from the rows of queries around it. If that is nothing, its answer never changes. */
    readonly borrowed: readonly Borrowed[];
    /** Makes it ready to give these columns. What comes of that answers it, as often as it is called. */
    readonly prepare: (columns: readonly number[]) => () => Rows;
};

/** Something that is another one each time a query is answered: a value in the row that a query around it is at. */
export type Borrowed = { readonly value: () => Cell; readonly from?: Scope };

/** A table in FROM. */
export type Place = {
    readonly name: string;
    readonly plan: Plan;
    /** The columns that the query reads, and where their values stand in its rows. */
    readonly needed: number[];
    readonly slots: number[];
    /** Columns that a table before this one has, too, and that USING has made one of. */
    readonly doubles: Set<number>;
    /** Columns that are found only with the table's name, as the name alone means the one that USING has made. */
    readonly hidden: Set<number>;
    /** Columns that show the value of a later table where they have none, as an outer join with USING has made them. */
    readonly eithers: Map<number, Read>;
};

/** What the rows of a query are made of. */
export type Scope = {
    readonly places: Place[];
    /** Columns that the file has only formulas for, by their names in small letters. */
    readonly formulas: Map<string, Read>;
    /** How many values a row has. It grows while the expressions find their columns. */
    width: number;
    /** The row that the query is at, for the queries inside it. */
    row: Row;
};

/** What an expression can refer to, and what it has referred to. */
export type Context = Around & {
    readonly scope: Scope;
    /** The names of the answer's columns, for the parts of a query that can use them. */
    readonly results?: ReadonlyMap<string, Expression>;
    /** Where aggregate functions are gathered, for the parts of a query in which they can stand. */
    readonly gathers?: Gathers;
    /** The tables that the expression reads, and what it takes from elsewhere. */
    readonly uses: Set<Place>;
    readonly borrowed: Borrowed[];
    /** Answers the queries in the expression whose answers never change. It is done once. */
    readonly first: (() => Promise<void>)[];
    /** Answers those that depend on the row, before the expression is worked out for it. */
    readonly before: ((row: Row) => Promise<void>)[];
};

/** The aggregate functions of a query. What they give stands behind the values of a row, in their order. */
export type Gathers = {
    /** For what the functions are given: this is worked out for each row, before the rows come into groups. */
    readonly context: Context;
    readonly calls: Gathering[];
};

type Gathering = {
    /** The function as it stands in the question. */
    readonly text: string;
    /** What gives its value for a group, wherever it stands. */
    readonly result: Compiled;
    readonly values: (row: Row) => Cell[];
    /** Which rows it takes, if not all. */
    readonly where?: Compiled;
    readonly gather: (memory: Memory) => Gatherer;
    /** Whether the other values of a group come from the row that this one is found in: `SELECT name, max(age)`. */
    readonly isLeading: boolean;
};

/** An expression that is ready to be worked out for rows. */
export type Compiled = {
    readonly run: (row: Row) => Cell;
    /** What it says of comparisons with it, as a column does. */
    readonly affinity: Affinity;
    readonly collation?: Collation;
    /** Whether COLLATE stands behind it, or in it. That goes before the collations of columns. */
    readonly isCollated?: boolean;
    /** The name and the type, if it is a column of a table. Else the type is empty. */
    readonly name?: string;
    readonly type: string;
};

/** What gives a column to an expression that names it. */
export type Read = (context: Context) => Compiled;

export const newScope = (): Scope => ({ places: [], formulas: new Map(), width: 0, row: [] });

export const newPlace = (name: string, plan: Plan): Place => ({
    name,
    plan,
    needed: [],
    slots: [],
    doubles: new Set(),
    hidden: new Set(),
    eithers: new Map(),
});

/** An expression whose value has no type of its own. A COLLATE in one of its parts goes for all of it. */
export function working(run: (row: Row) => Cell, parts: readonly Compiled[] = []): Compiled {
    const collation = parts.find(({ isCollated }) => isCollated)?.collation;
    return { run, affinity: "none", collation, isCollated: collation !== undefined, type: "" };
}

/** A context for one more expression of the same query. */
export function newContext(around: Around, scope: Scope, more?: Pick<Context, "results" | "gathers">): Context {
    const { question, named, outer } = around;
    return { question, named, outer, scope, ...more, uses: new Set(), borrowed: [], first: [], before: [] };
}
