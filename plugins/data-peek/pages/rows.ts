// The first rows of a table on a page, and all of a row that the person opens.

import { type Content, ui, type Value } from "glint";
import type { Column } from "../data/table.ts";
import { say } from "../words.ts";
import { type Kept, MOST_COLUMNS, shortened, type Style, styleOf } from "./cells.ts";

/** The most letters of a value that stand in a row. */
const MOST_IN_ROW = 300;

/** The rows that a page has of a table, and the one that the person has opened. */
export type Shown = {
    readonly columns: readonly Column[];
    readonly rows: readonly Kept[][];
    opened?: Kept[];
};

/** A table of the first rows. `total` is how many there are in all, if that is known. */
export function rowsOf(shown: Shown, { id, total }: { id: string; total?: number }): Content {
    const { rows, opened } = shown;
    // Where a column can't be read, the rows only have those before it.
    const n = rows[0]?.length ?? MOST_COLUMNS;
    const columns = shown.columns.slice(0, n);
    const styles = columns.map(({ name }, at) =>
        styleOf(
            name,
            rows.map((row) => row[at]),
        ),
    );
    const heads = columns.map(({ name }, at) => ({
        title: name,
        kind: styles[at].kind,
        value: (row: Kept[]) => inLine(styles[at].valueOf(row[at])),
    }));
    const open = (row: Kept[]) => void (shown.opened = row);
    const all = shown.columns.length;
    return [
        all > n && ui.note(say("These are the first {n} of {all} columns", { n, all })),
        ui.table(heads, rows, { id, total, open }),
        opened
            ? inFull(columns, styles, opened)
            : rows.length > 0 && ui.text(say("Double-click a row to see all of it.")),
    ];
}

/** A value as it stands in a row, where nobody sees the end of a long text. */
export const inLine = (value: Value): Value => (typeof value === "string" ? shortened(value, MOST_IN_ROW) : value);

/** All values of a row under one another. */
function inFull(columns: readonly Column[], styles: readonly Style[], row: readonly Kept[]): Content {
    const empty = columns.filter((_, at) => row[at] === null).map(({ name }) => name);
    return [
        ui.facts(columns.map(({ name }, at): [string, Value] => [name, styles[at].valueOf(row[at])])),
        empty.length > 0 && ui.text`${say("Without a value: {names}", { names: empty.join(", ") })}`,
    ];
}
