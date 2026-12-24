// Reads the statements that made a database's tables and views. SQLite keeps them as they were written.

import type { Affinity, Collation, Column } from "../../data/table.ts";
import type { Cell } from "../../data/values.ts";
import { type Cursor, cursorOver } from "../../sql/cursor.ts";
import { readUnary } from "../../sql/expressions.ts";
import { Mistake } from "../../sql/mistake.ts";
import { affinityOf, cast, kept, numberOf } from "../../sql/numbers.ts";
import type { Expression } from "../../sql/syntax.ts";

export type Declared = {
    readonly columns: readonly DeclaredColumn[];
    /** The names of the columns in PRIMARY KEY. */
    readonly key: readonly string[];
    readonly hasRowid: boolean;
};

export type DeclaredColumn = Column & {
    /** Its value in rows that were written before there was the column. */
    readonly preset: Cell;
    /** Whether PRIMARY KEY stands behind it, or even PRIMARY KEY DESC. */
    readonly isKey: boolean;
    readonly isFalling: boolean;
    /** What its values are worked out by, if they don't stand in the file. */
    readonly formula?: string;
};

/** The words behind the name and the type of a column. */
const CONSTRAINTS = "CONSTRAINT PRIMARY NOT NULL UNIQUE CHECK DEFAULT COLLATE REFERENCES GENERATED AS".split(" ");

/** The words that begin a rule for the whole table. */
const RULES = ["CONSTRAINT", "PRIMARY", "UNIQUE", "CHECK", "FOREIGN"];

/** What `CREATE TABLE name (…)` says. */
export function readTable(sql: string): Declared {
    const cursor = cursorOver(sql);
    while (cursor.peek().key !== "(" && cursor.peek().kind !== "end") cursor.next();
    const written: Omit<DeclaredColumn, "affinity">[] = [];
    let key: string[] = [];
    cursor.inside(() =>
        cursor.list(() => {
            if (!RULES.includes(cursor.peek().key)) written.push(readColumn(cursor));
            // Rules can follow one another without a comma.
            while (!isEndOfPart(cursor)) {
                if (cursor.takes("PRIMARY", "KEY")) key = cursor.inside(() => cursor.list(() => readKeyColumn(cursor)));
                else skip(cursor);
            }
        }),
    );
    let [hasRowid, isStrict] = [true, false];
    while (cursor.peek().kind !== "end") {
        if (cursor.takes("WITHOUT", "ROWID")) hasRowid = false;
        else if (cursor.takes("STRICT")) isStrict = true;
        else cursor.next();
    }
    const columns = written.map((column) => {
        // A strict table keeps every value of ANY as it is.
        const affinity = isStrict && /^any$/i.test(column.type) ? "blob" : affinityOf(column.type);
        return { ...column, affinity, preset: kept(column.preset, affinity) };
    });
    const inPlace = columns.filter((column) => column.isKey).map(({ name }) => name);
    return { columns, key: inPlace.length ? inPlace : key, hasRowid };
}

/** The question and the columns of `CREATE VIEW name (…) AS SELECT …`. */
export function readView(sql: string): { question: string; columns?: string[] } {
    const cursor = cursorOver(sql);
    while (cursor.peek().key !== "(" && cursor.peek().key !== "AS" && cursor.peek().kind !== "end") cursor.next();
    const columns = cursor.peek().key === "(" ? cursor.inside(() => cursor.list(() => cursor.next().text)) : undefined;
    cursor.expects("AS");
    return { question: sql.slice(cursor.peek().at), columns };
}

function readColumn(cursor: Cursor): Omit<DeclaredColumn, "affinity"> {
    const name = cursor.next().text;
    const type = readType(cursor);
    let collation: Collation = "BINARY";
    let preset: Cell = null;
    let formula: string | undefined;
    let [isKey, isFalling] = [false, false];
    while (!isEndOfPart(cursor)) {
        if (cursor.takes("PRIMARY", "KEY")) [isKey, isFalling] = [true, cursor.takes("DESC")];
        else if (cursor.takes("COLLATE")) collation = collationOf(cursor.next().text);
        else if (cursor.takes("DEFAULT")) preset = readPreset(cursor, affinityOf(type));
        else if (cursor.takes("AS")) {
            const { at } = cursor.peek();
            skip(cursor);
            const written = cursor.textFrom(at);
            formula = cursor.takes("STORED") ? undefined : written;
        } else skip(cursor);
    }
    return { name, type, collation, preset, isKey, isFalling, formula };
}

/** The type of a column: any words, and maybe a length in brackets. Behind one in quotes, nothing counts. */
function readType(cursor: Cursor): string {
    const { at, kind, text } = cursor.peek();
    let type = "";
    while (!isEndOfPart(cursor) && !CONSTRAINTS.includes(cursor.peek().key)) {
        skip(cursor);
        type = cursor.textFrom(at);
    }
    return kind === "name" || kind === "text" ? text : type;
}

/** What stands behind DEFAULT, if that is a value, which can be in brackets. */
function readPreset(cursor: Cursor, affinity: Affinity): Cell {
    const { key, at } = cursor.peek();
    if (key !== "(") return presetFrom(cursor, affinity);
    skip(cursor);
    try {
        return presetFrom(cursorOver(cursor.textFrom(at)), affinity);
    } catch (error) {
        if (!(error instanceof Mistake)) throw error;
        // SQLite adds a column with such a default only while a table is empty, so that no row is without it.
        return null;
    }
}

/** A number with its sign, which can be in brackets. */
const NUMBER = /^[\s(+]*(?:(-)[\s(]*)?([\d.][\w.]*(?:(?<=e)[+-]\d+)?)/i;

function presetFrom(cursor: Cursor, affinity: Affinity): Cell {
    const { at } = cursor.peek();
    const value = constantOf(readUnary(cursor));
    if (affinity !== "text" || typeof value !== "number") return value;
    // As a text, such a number keeps all that was written, as in 1.10.
    const [, sign = "", digits] = NUMBER.exec(cursor.textFrom(at)) ?? [];
    return digits ? sign + digits.replaceAll("_", "") : value;
}

/** A column in `PRIMARY KEY (a, b COLLATE NOCASE DESC)`. */
function readKeyColumn(cursor: Cursor): string {
    const { text } = cursor.next();
    while (!isEndOfPart(cursor)) cursor.next();
    return text;
}

const isEndOfPart = (cursor: Cursor): boolean => {
    const { key, kind } = cursor.peek();
    return key === "," || key === ")" || kind === "end";
};

/** Goes past a token, or past all that stands in brackets. */
function skip(cursor: Cursor): void {
    if (cursor.peek().key !== "(") {
        cursor.next();
        return;
    }
    cursor.inside(() => {
        while (cursor.peek().key !== ")" && cursor.peek().kind !== "end") skip(cursor);
    });
}

/** What programs add to the three collations that SQLite has isn't in the file. */
function collationOf(name: string): Collation {
    const known = name.toUpperCase();
    return known === "NOCASE" || known === "RTRIM" ? known : "BINARY";
}

/** The value of what stands behind DEFAULT. A word without quotes is a text there. */
function constantOf(expression: Expression): Cell {
    switch (expression.kind) {
        case "value":
            return expression.value;
        case "column":
            return expression.name;
        case "cast":
            return cast(constantOf(expression.of), affinityOf(expression.to));
        case "unary": {
            const value = constantOf(expression.of);
            return value === null || expression.operator !== "-" ? value : -numberOf(value);
        }
        default:
            return null;
    }
}
