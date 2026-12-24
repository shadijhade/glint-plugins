// A table of what is in a file, with a box to search in it once there is more than one sees at a glance.

import { type Column, type Content, ui } from "glint";
import { finder } from "../text/search.ts";
import { say } from "../words.ts";

/** The most rows that a page has. */
export const MOST_ROWS = 5_000;

/** With more rows than this there is a box to search in them. */
export const FEW = 10;

interface Searched<Row> {
    readonly columns: readonly Column<Row>[];
    /** The texts of a row that are searched. */
    readonly textsOf: (row: Row) => readonly string[];
    /** What stands above the rows that belong together. */
    readonly group?: (row: Row) => string;
    readonly open: (row: Row) => Promise<void>;
}

export function searchedRows<Row>(
    rows: readonly Row[],
    { columns, textsOf, group, open }: Searched<Row>,
): () => Content {
    let words = "";
    let found = rows;
    const search = (typed: string) => {
        words = typed;
        const isFound = finder(words);
        found = rows.filter((row) => isFound(...textsOf(row)));
    };
    return () => [
        rows.length > FEW && ui.input(say("Search"), words, { id: "words", change: search }),
        ui.table(columns, found.slice(0, MOST_ROWS), { id: "rows", total: found.length, group, open }),
    ];
}
