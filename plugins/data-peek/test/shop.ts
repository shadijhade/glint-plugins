// A small shop for questions in SQL, and what answers them.

import assert from "node:assert/strict";
import type { Table } from "../data/table.ts";
import { plain, type Plain, type Row } from "../data/values.ts";
import { answerTo } from "../sql/ask.ts";
import { affinityOf } from "../sql/numbers.ts";

/**
 * A table with columns such as "id INTEGER". Its rows come in pieces of two, as answers can't depend on where one ends.
 */
export function tableOf(name: string, columns: readonly string[], rows: readonly Row[]): Table {
    const described = columns.map((column) => {
        const [title, type = ""] = column.split(" ");
        return { name: title, type, affinity: affinityOf(type) };
    });
    return {
        name,
        columns: described,
        hasRowid: true,
        hasSqlNumbers: true,
        async *rows(wanted) {
            for (let at = 0; at < rows.length; at += 2) {
                // The number of a row is what stands behind the last column.
                const piece = rows.slice(at, at + 2).map((row, index) => [...row, BigInt(at + index + 1)]);
                yield piece.map((row) => wanted.map((column) => row[column]));
            }
        },
    };
}

export const SHOP: readonly Table[] = [
    tableOf(
        "cities",
        ["id INTEGER", "name TEXT", "country TEXT", "people INTEGER"],
        [
            [1n, "Oslo", "NO", 717_710n],
            [2n, "Rome", "IT", 2_748_109n],
            [3n, "Bern", "CH", 134_794n],
            [4n, "Atlantis", null, null],
        ],
    ),
    tableOf(
        "customers",
        ["id INTEGER", "name TEXT", "city INTEGER"],
        [
            [1n, "Ada", 1n],
            [2n, "Bob", 1n],
            [3n, "Cem", 2n],
            [4n, "Dora", null],
        ],
    ),
    tableOf(
        "orders",
        ["id INTEGER", "customer INTEGER", "day TEXT", "total REAL", "note TEXT"],
        [
            [10n, 1n, "2026-10-01", 20.5, null],
            [11n, 1n, "2026-10-03", 5.25, "gift"],
            [12n, 2n, "2026-10-03", 100, ""],
            [13n, 3n, "2026-11-01", null, "late"],
            [14n, 9n, "2026-11-02", 7.5, null],
        ],
    ),
];

type Answered = { readonly columns: readonly string[]; readonly rows: readonly (readonly Plain[])[] };

/** Answers a question about some tables, which are those of the shop unless it is said. */
export async function answer(question: string, tables = SHOP): Promise<Answered> {
    const { columns, rows } = answerTo(question, [{ name: "shop", tables, views: [] }], async () => {});
    const all: Plain[][] = [];
    for await (const piece of rows()) all.push(...piece.map((row) => row.map(plain)));
    return { columns: columns.map(({ name }) => name), rows: all };
}

/** Compares expressions with their values as SQL writes them: 1, 1.0, 'text', X'00' or NULL. */
export async function assertValues(expected: Record<string, string>): Promise<void> {
    const expressions = Object.keys(expected);
    const [row] = (await answer(`SELECT ${expressions.map((one) => `quote(${one})`).join(", ")}`)).rows;
    assert.deepEqual(Object.fromEntries(expressions.map((expression, at) => [expression, row[at]])), expected);
}
