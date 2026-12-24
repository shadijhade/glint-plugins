// Writes tables as texts that other programs read.

import { app } from "glint";
import { hexOf, replaced } from "./bytes.ts";
import { digitsOf, jsonOf } from "./json.ts";
import { unique } from "./names.ts";
import type { Column } from "./table.ts";
import type { Cell, Row, Rows } from "./values.ts";

/** What a table can be written as. In "jsonl", each row is JSON on a line of its own. */
export const FORMATS = ["csv", "excel", "json", "jsonl", "tsv"] as const;

export type Format = (typeof FORMATS)[number];

/** What the name of such a file ends in. */
export const typeOf = (format: Format): string => (format === "excel" ? "csv" : format);

/** A table as a text, in the pieces in which its rows come. */
export function written(format: Format, columns: readonly Column[], rows: Rows): AsyncIterable<string> {
    const names = columns.map(({ name }) => name);
    switch (format) {
        case "csv":
            return inLines(names, rows, { separator: "," });
        case "tsv":
            return inLines(names, rows, { separator: "\t" });
        case "excel":
            // Without the mark, Excel takes the text for one in an old encoding. What stands between the values and
            // before the decimals has to be what the region has.
            return inLines(names, rows, {
                mark: "\ufeff",
                separator: app.decimal === "," ? ";" : ",",
                decimal: app.decimal,
            });
        case "json":
            return inArray(names, rows);
        case "jsonl":
            return inObjects(names, rows);
    }
}

type Way = { readonly separator: string; readonly mark?: string; readonly decimal?: string };

/** Each row on a line, below the names of the columns. The rule for quotes and line breaks is that of RFC 4180. */
async function* inLines(names: readonly string[], rows: Rows, way: Way): AsyncGenerator<string> {
    const { separator, mark = "", decimal = "." } = way;
    // Spaces at the ends would be cut off by some programs, and an empty text would be nothing.
    const special = new RegExp(`["\\r\\n${separator}]|^\\s|\\s$|^$`);
    const inQuotes = (text: string) => (special.test(text) ? `"${replaced(text, '"', '""')}"` : text);
    const valueOf = (cell: Cell) => {
        if (cell === null) return "";
        const isExact = typeof cell === "number" || (typeof cell === "object" && "decimal" in cell);
        return inQuotes(isExact ? textOf(cell).replace(".", decimal) : textOf(cell));
    };
    // A line with nothing in it would be no row.
    const lineOf = (row: Row) => (row.length === 1 && row[0] === null ? '""' : row.map(valueOf).join(separator));
    yield `${mark}${names.map(inQuotes).join(separator)}\r\n`;
    for await (const piece of rows) yield piece.map((row) => `${lineOf(row)}\r\n`).join("");
}

function textOf(cell: Exclude<Cell, null>): string {
    if (typeof cell === "number") return digitsOf(cell);
    if (typeof cell !== "object") return String(cell);
    if (cell instanceof Uint8Array) return hexOf(cell);
    return "json" in cell ? cell.json : cell.decimal;
}

/** An array with an object for each row. Each is on a line of its own, so that people can read it, too. */
async function* inArray(names: readonly string[], rows: Rows): AsyncGenerator<string> {
    let before = "[\n";
    for await (const objects of objectsOf(names, rows)) {
        if (objects.length === 0) continue;
        yield before + objects.join(",\n");
        before = ",\n";
    }
    yield before === "[\n" ? "[]\n" : "\n]\n";
}

async function* inObjects(names: readonly string[], rows: Rows): AsyncGenerator<string> {
    for await (const objects of objectsOf(names, rows)) yield objects.map((object) => `${object}\n`).join("");
}

/** Each row as an object. Two of its members can't have the same name. */
async function* objectsOf(names: readonly string[], rows: Rows): AsyncGenerator<string[]> {
    const keys = unique(names).map((name) => `${JSON.stringify(name)}:`);
    for await (const piece of rows) {
        yield piece.map((row) => `{${row.map((cell, column) => keys[column] + jsonOf(cell)).join(",")}}`);
    }
}
