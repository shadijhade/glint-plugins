// Opens files in which a table is written as a text, as CSV and TSV.

import type { Item } from "glint";
import { nameAt, unique } from "../../data/names.ts";
import type { Source } from "../../data/table.ts";
import type { Cell, Rows } from "../../data/values.ts";
import { say } from "../../words.ts";
import { beginningOf, own, textsOf } from "./decode.ts";
import { dialectOf, usualIn } from "./dialect.ts";
import { type Kind, kindOf } from "./kinds.ts";
import { type Dialect, recordsOf, type Values } from "./records.ts";

/** How many characters at the beginning tell how the table is written, and how many tell what its columns are. */
const LINES = 1 << 16;
const ROWS = 1 << 20;

/** What the first rows say of the table. */
type Layout = {
    readonly names: readonly string[];
    readonly kinds: readonly Kind[];
    readonly hasNames: boolean;
    /** How many rows stand above its values, and how many of them are titles. */
    readonly above: number;
    readonly titles: number;
};

export async function openCsv(item: Item): Promise<Source> {
    const { encoding, text } = await beginningOf(item);
    // The first line of some files is for Excel, and says what stands between the values.
    const [told, separator] = /^sep=([^\w"'])\r?\n/i.exec(text) ?? [""];
    const lines = text.slice(told.length, LINES);
    const found = dialectOf(lines, text.length <= LINES, item.type);
    const dialect = separator ? { ...found, separator } : found;
    const before = told ? 1 : 0;
    const rows = await firstRows(item, encoding, dialect);
    const layout = layoutOf(rows.slice(before), dialect, before);
    const { names, kinds, titles } = layout;
    return {
        kind: dialect.separator === "\t" ? "TSV" : "CSV",
        tables: [
            {
                name: "",
                columns: names.map((name, column) => ({
                    name,
                    type: kinds[column].type,
                    affinity: kinds[column].affinity,
                })),
                rows: (columns) => readRows(item, encoding, dialect, layout, columns),
            },
        ],
        views: [],
        facts: [
            [say("Separator"), nameOf(dialect.separator)],
            [say("Encoding"), encoding.toUpperCase().replace("WINDOWS", "Windows")],
        ],
        notes: [
            titles > 0 && say("{n} lines above the table are left out", { n: titles }),
            !layout.hasNames && say("The first line has no names, so the columns are called by their numbers"),
        ].filter((note) => note !== false),
    };
}

/** The rows that tell what the columns are. There is more than one, however long they are. */
async function firstRows(item: Item, encoding: string, dialect: Dialect): Promise<Values[]> {
    let length = 0;
    async function* texts() {
        for await (const text of textsOf(item, encoding)) {
            length += text.length;
            yield text;
        }
    }
    const rows: Values[] = [];
    for await (const piece of recordsOf(texts(), dialect)) {
        rows.push(...piece);
        if (length >= ROWS && rows.length > 1) break;
    }
    return rows;
}

function nameOf(separator: string): string {
    switch (separator.trim()) {
        case "":
            return say("Tab");
        case ";":
            return say("Semicolon");
        case "|":
            return say("Vertical bar");
        case ",":
            return say("Comma");
        default:
            return separator;
    }
}

/** Finds the table in the first rows. Before them, there are some more that are no part of it. */
function layoutOf(rows: readonly Values[], { separator }: Dialect, before: number): Layout {
    const { length: usual } = usualIn(rows);
    const titles =
        usual > 1
            ? Math.max(
                  0,
                  rows.findIndex((row) => !isTitle(row)),
              )
            : 0;
    const [first = [], ...others] = rows.slice(titles);
    const width = Math.max(usual, first.length);
    const kindsOf = (some: readonly Values[]) =>
        Array.from({ length: width }, (_, column) =>
            kindOf(
                some.map((row) => row[column] ?? null),
                separator === ";",
            ),
        );
    const kinds = kindsOf(others);
    const hasNames = isHead(first, others, kinds);
    // R begins each row with the row's own name, and has no name for that column.
    const shift = first.length === usual - 1 ? 1 : 0;
    const names = Array.from({ length: width }, (_, column) => {
        const name = hasNames ? first[column - shift]?.replace(/\s+/g, " ").trim() : undefined;
        return name || nameAt(column);
    });
    return {
        names: unique(names),
        kinds: hasNames ? kinds : kindsOf([first, ...others]),
        hasNames,
        above: before + titles + Number(hasNames),
        titles,
    };
}

/**
 * A title above a table is a text in the first place of a row that has nothing else. Below it, there can be empty rows.
 */
const isTitle = ([first, ...others]: Values): boolean =>
    !/^[-\d]/.test(first ?? "") && others.every((value) => value === null);

const YEAR = /^(?:19|20)\d\d$/;

/** Whether a row has the names of the columns. Then it looks other than what is below it. */
function isHead(first: Values, others: readonly Values[], kinds: readonly Kind[]): boolean {
    const names = first.filter((value) => value !== null);
    if (others.length === 0) return !names.some((name) => /^-?\d/.test(name));
    const typed = kinds.flatMap(({ looks }, column) => {
        const name = first[column];
        return looks && name ? [{ column, name, fits: looks.test(name.trim()) }] : [];
    });
    if (typed.some(({ fits }) => !fits)) return true;
    // Years can be names of columns with other numbers.
    const isYears = typed.length > 1 && typed.every(({ name }) => YEAR.test(name));
    if (typed.length > 0)
        return isYears && !others.every((row) => typed.every(({ column }) => YEAR.test(row[column] ?? "")));
    // Where all is text, nobody can know. But names differ, and no name stands below itself.
    if (names.length === 0 || new Set(names).size < names.length) return false;
    return !first.some((value, column) => value !== null && others.some((row) => row[column] === value));
}

async function* readRows(
    item: Item,
    encoding: string,
    dialect: Dialect,
    { kinds, above }: Layout,
    columns: readonly number[],
): Rows {
    const last = kinds.length - 1;
    const valueIn = (row: Values, column: number): string | null => {
        // A separator that isn't in quotes, though it belongs to the text: the last column gets all that is too much.
        const isLong =
            column === last && row.length > kinds.length && row.slice(last + 1).some((value) => value !== null);
        return isLong ? row.slice(last).join(dialect.separator) : (row[column] ?? null);
    };
    const cellIn = (row: Values, column: number): Cell => {
        const value = valueIn(row, column);
        return value === null ? null : kinds[column].cellOf(own(value));
    };
    let skipped = 0;
    for await (const records of recordsOf(textsOf(item, encoding), dialect)) {
        const rows = skipped < above ? records.slice(above - skipped) : records;
        skipped += records.length - rows.length;
        if (rows.length) yield rows.map((row) => columns.map((column) => cellIn(row, column)));
    }
}
