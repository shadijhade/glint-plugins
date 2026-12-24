// Opens files as the plugin does, and gives all that is in them.

import assert from "node:assert/strict";
import { type Item, plugin } from "glint";
import { startGlint } from "glint/test";
import { allOf, type Source, type Table } from "../data/table.ts";
import type { Row } from "../data/values.ts";
import { openSource } from "../readers/open.ts";
import { tableFrom } from "../sql/ask.ts";
import type { Bytes } from "./bytes.ts";

/** A table as the tests look at it: the names of its columns with their types, such as "id INTEGER", and its rows. */
type Whole = { readonly columns: string[]; readonly rows: Row[] };

/**
 * Calls a function with a file that has this name and these bytes. Only a call of Glint can read one. The region is
 * that of the person.
 */
export async function withFile<Found>(
    name: string,
    data: string | Bytes,
    use: (item: Item) => Promise<Found>,
    region?: string,
): Promise<Found> {
    const path = `C:\\${name}`;
    const found: Found[] = [];
    const commands = { use: async ({ items: [item] }: { items: Item[] }) => void found.push(await use(item)) };
    const glint = await startGlint({
        plugin: plugin({ commands }),
        manifest: { commands: [{ label: "Use", call: "use" }], may: [{ read: "chosen" }] },
        files: { [path]: { data } },
        region,
    });
    await glint.run("Use", path);
    return found[0];
}

const watch = async () => {};

/** What the file says of itself, and all its tables and views by their names. */
export const opened = (name: string, data: string | Bytes, region?: string) => withFile(name, data, contentOf, region);

/** The same of a file of which only so many bytes come at once. */
export const openedInParts = (name: string, data: string | Bytes, size: number) =>
    withFile(name, data, (item) => {
        const inParts = {
            async *stream() {
                for (let at = 0; at < item.size; at += size) yield await item.bytes(at, size);
            },
        };
        return contentOf(Object.assign(Object.create(item), inParts));
    });

async function contentOf(item: Item) {
    const source = await openSource(item, { most: Infinity, watch });
    const { kind, facts, notes } = source;
    return { kind, facts: Object.fromEntries(facts), notes, tables: await tablesOf(source) };
}

async function tablesOf({ tables, views }: Source): Promise<Record<string, Whole>> {
    const file = { name: "file", tables, views };
    const all: Record<string, Whole> = {};
    for (const table of [...tables, ...views.map((view) => tableFrom(view, file, watch))]) {
        all[table.name] = {
            columns: table.columns.map(({ name, type }) => `${name} ${type}`.trimEnd()),
            rows: await rowsOf(table, allOf(table.columns)),
        };
    }
    return all;
}

/** The rows of a table with only some of its columns, by their numbers. */
export async function rowsOf(table: Table, columns: readonly number[]): Promise<Row[]> {
    const rows: Row[] = [];
    for await (const piece of table.rows(columns)) rows.push(...piece);
    return rows;
}

/** How many rows each piece of the first table has. */
export const piecesIn = (name: string, data: string | Bytes): Promise<number[]> =>
    withFile(name, data, async (item) => {
        const { tables } = await openSource(item, { most: Infinity, watch });
        const pieces: number[] = [];
        for await (const { length } of tables[0].rows(allOf(tables[0].columns))) pieces.push(length);
        return pieces;
    });

export const sumOf = (numbers: readonly number[]): number => numbers.reduce((sum, number) => sum + number, 0);

/** A file that knows how many bytes of it were read. */
export function counted(item: Item): { file: Item; readSoFar: () => number } {
    let count = 0;
    const file: Item = Object.create(item);
    file.bytes = async (at, length) => {
        const bytes = await item.bytes(at, length);
        count += bytes.length;
        return bytes;
    };
    return { file, readSoFar: () => count };
}

/** Damages a file in many places, one after another. Each time it has to be read, or to be refused with a sentence. */
export async function readDamaged(name: string, bytes: Bytes): Promise<void> {
    const step = Math.ceil(bytes.length / 400);
    for (let at = 0; at < bytes.length; at += step) {
        for (const byte of [0, 255, bytes[at] ^ 1]) {
            const copy = bytes.slice();
            copy[at] = byte;
            // All other kinds of errors are faults in the code.
            await opened(name, copy).catch((error) => assert.equal(error.name, "Error", `Byte ${at}: ${error.stack}`));
        }
    }
}
