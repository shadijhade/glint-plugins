// Opens an Arrow file. It has the same messages as a stream does, and at its end a list of the places where they are.

import type { Item } from "glint";
import { type Reading, readingOf } from "../../data/blocks.ts";
import { broken } from "../../data/broken.ts";
import { utf8From, viewOf } from "../../data/bytes.ts";
import { counting, type Keeping } from "../../data/memory.ts";
import { HEAVY, PIECE, type Source } from "../../data/table.ts";
import type { Cell, Rows } from "../../data/values.ts";
import { say } from "../../words.ts";
import { cellsOf, type Dictionaries } from "./cells.ts";
import { dictionariesOf } from "./dictionaries.ts";
import { type Flat, listIn, numberAt, numberIn, rootOf, tableIn, tablesIn } from "./flat.ts";
import { DICTIONARY, type Message, messageAt, ROWS, SCHEMA } from "./messages.ts";
import { endOfPiece } from "./pieces.ts";
import { type Field, fieldOf } from "./schema.ts";
import { type Vector, vectorsOf } from "./vectors.ts";

/** What a file begins and ends with, and what one of the first version of Feather begins with. */
const MARK = "ARROW1";
const OLD_MARK = "FEA1";

/** What the columns are, and the messages behind that. */
type Content = { readonly schema: Flat; readonly messages: () => AsyncIterable<Message> };

export async function openArrow(item: Item): Promise<Source> {
    const beginning = utf8From(await item.bytes(0, MARK.length));
    if (beginning.startsWith(OLD_MARK)) {
        throw new Error(say("It is a Feather file of the first version, which can't be read here"));
    }
    const read = readingOf(item);
    const isFile = beginning === MARK;
    const { schema, messages } = isFile ? await contentOfFile(item, read) : await contentOfStream(item);
    if (numberIn(schema, 0, 2) !== 0) {
        throw new Error(say("Its numbers are written for another kind of processor, and can't be read here"));
    }
    const fields = tablesIn(schema, 1).map(fieldOf);
    const vectors = (some: readonly Field[], batch: Flat, body: number, parts: Keeping) =>
        vectorsOf(some, batch, read, body, parts);
    const columns = fields.map(({ name, type, affinity }) => ({ name, type, affinity }));
    const rows = (wanted: readonly number[]) => rowsOf(fields, wanted, messages(), vectors);
    return {
        kind: isFile ? "Arrow" : say("Arrow stream"),
        tables: [{ name: "", columns, isByColumns: true, rows }],
        views: [],
        facts: [],
        notes: [],
    };
}

async function contentOfFile(item: Item, read: Reading): Promise<Content> {
    const end = await read(item.size - 10, 10);
    if (utf8From(end.subarray(4)) !== MARK) throw broken();
    const size = viewOf(end).getUint32(0, true);
    const footer = rootOf(await read(item.size - 10 - size, size));
    const schema = tableIn(footer, 1);
    if (!schema) throw broken();
    /** Each place takes 24 bytes with the lengths behind it. */
    const placesIn = (field: number) => {
        const { length, start } = listIn(footer, field);
        return Array.from({ length }, (_, index) => numberAt(footer.view, start + index * 24, 8));
    };
    const places = [...placesIn(2), ...placesIn(3)];
    return {
        schema,
        async *messages() {
            for (const place of places) {
                const message = await messageAt(item, place);
                if (!message) throw broken();
                yield message;
            }
        },
    };
}

async function contentOfStream(item: Item): Promise<Content> {
    const first = await messageAt(item, 0);
    if (first?.kind !== SCHEMA) throw broken();
    return {
        schema: first.content,
        async *messages() {
            let message = await messageAt(item, first.end);
            for (; message; message = await messageAt(item, message.end)) yield message;
        },
    };
}

async function* rowsOf(
    fields: readonly Field[],
    wanted: readonly number[],
    messages: AsyncIterable<Message>,
    vectors: (fields: readonly Field[], batch: Flat, body: number, parts: Keeping) => Vector[],
): Rows {
    const dictionaries = dictionariesOf(fields, vectors);
    const parts = counting();
    try {
        for await (const { kind, content, body } of messages) {
            if (kind === DICTIONARY) dictionaries.add(content, body);
            if (kind !== ROWS) continue;
            const columns = vectors(fields, content, body, parts);
            const count = numberIn(content, 0, 8);
            if (columns.some((column) => column.length !== count)) throw broken();
            yield* inRows(
                wanted.map((column) => columns[column]),
                count,
                dictionaries.read,
            );
            parts.clear();
        }
    } finally {
        parts.clear();
        dictionaries.clear();
    }
}

/** Puts the rows of a batch together from its columns. */
async function* inRows(columns: readonly Vector[], count: number, dictionaries: Dictionaries): Rows {
    for (let [from, to] = [0, 0]; from < count; from = to) {
        to = Math.min(from + PIECE, count);
        for (const column of columns) to = await endOfPiece(column, from, to, HEAVY / columns.length);
        const cells: Cell[][] = [];
        for (const column of columns) cells.push(await cellsOf(column, from, to, dictionaries));
        yield Array.from({ length: to - from }, (_, row) => cells.map((column) => column[row]));
    }
}
