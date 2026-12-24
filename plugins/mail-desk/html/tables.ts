// The tables in HTML. Most of those in mail only put things beside one another, and few have data in them.

import { type Block, type Span, spansIn, wordsOf } from "../text/blocks.ts";
import { partsOf } from "./seen.ts";
import type { Element, Node } from "./tree.ts";

interface Cell {
    readonly blocks: readonly Block[];
    readonly isHead: boolean;
    /** Over how many columns and rows it goes. */
    readonly columns: number;
    readonly rows: number;
}

/** What a table says. `read` gives what is in one of its cells. */
export function tableIn(table: Element, read: (cell: Element) => Block[]): Block[] {
    const rows = rowsIn(table.children).map((row) =>
        partsOf(row.children, "td", "th").map((cell) => ({
            blocks: read(cell),
            isHead: cell.name === "th",
            columns: countIn(cell, "colspan"),
            rows: countIn(cell, "rowspan"),
        })),
    );
    // What stands alone above all columns is a title.
    const begin = rows.findIndex((cells) => cells.length > 1);
    const data = rows.slice(begin);
    if (begin < 0 || !isData(data)) return rows.flatMap(besideOneAnother);
    return [...rows.slice(0, begin).flatMap(besideOneAnother), dataIn(data)];
}

const GROUPS = ["thead", "tbody", "tfoot", "form"];

const rowsIn = (children: readonly Node[]): Element[] =>
    partsOf(children, "tr", ...GROUPS).flatMap((row) => (GROUPS.includes(row.name) ? rowsIn(row.children) : [row]));

/** A table with data hardly ever has more, and a page has no room for them. */
const MOST_COLUMNS = 12;

const countIn = ({ attributes }: Element, name: string): number =>
    Math.min(Math.max(Math.trunc(Number(attributes.get(name) ?? 1)) || 1, 1), MOST_COLUMNS);

/** How many letters a cell with data has at most. */
const LONGEST = 200;

/** Whether the rows have short texts in columns. */
function isData(rows: readonly (readonly Cell[])[]): boolean {
    const isShort = ({ blocks, rows }: Cell) =>
        rows === 1 &&
        blocks.length < 2 &&
        blocks.every(({ kind }) => kind === "paragraph") &&
        lengthOf(blocks) <= LONGEST;
    const isFull = (cells: readonly Cell[]) => cells.filter(({ blocks }) => blocks.length > 0).length > 1;
    return (
        rows.filter(isFull).length > 1 && rows.every((cells) => cells.length <= MOST_COLUMNS && cells.every(isShort))
    );
}

const lengthOf = (blocks: readonly Block[]): number => wordsOf(spansIn(blocks)).length;

function dataIn(rows: readonly (readonly Cell[])[]): Block {
    const full = rows.map((cells) => cells.flatMap((cell) => [spansIn(cell.blocks), ...nothing(cell.columns - 1)]));
    const width = full.reduce((most, { length }) => Math.max(most, length), 0);
    // A column in which there is never anything only makes room.
    const used = Array.from({ length: width }, (_, at) => at).filter((at) =>
        full.some((cells) => cells[at]?.length > 0),
    );
    const table = full.map((cells) => used.map((at) => cells[at] ?? []));
    // Two columns without a head have what something is in the first one, and its value beside it.
    if (used.length > 2 || rows[0].some(({ isHead }) => isHead)) return { kind: "table", rows: table };
    const lines = table.map(([first, second]) => [...first, { text: " " }, ...second]);
    return { kind: "paragraph", spans: lines.flatMap((line, at) => (at > 0 ? [{ text: "\n" }, ...line] : line)) };
}

const nothing = (count: number): Span[][] => Array.from({ length: count }, () => []);

/** The longest row that stays in one line. */
const SHORT = 80;

/** What is in a row that has no data. Short texts in it, as the links above a newsletter, stay beside one another. */
function besideOneAnother(cells: readonly Cell[]): Block[] {
    const full = cells.map(({ blocks }) => blocks).filter((blocks) => blocks.length > 0);
    const spans = full.map((blocks) => (blocks.length === 1 && blocks[0].kind === "paragraph" ? blocks[0].spans : []));
    const isShort = spans.every((spans) => spans.length > 0 && !wordsOf(spans).includes("\n"));
    if (full.length < 2 || !isShort || wordsOf(spans.flat()).length > SHORT) return full.flat();
    return [
        { kind: "paragraph", spans: spans.flatMap((spans, at) => (at > 0 ? [{ text: "\u2003" }, ...spans] : spans)) },
    ];
}
