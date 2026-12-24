// Writes Arrow files and streams, as the format says it. A test gives the bytes of each part itself.

import { type Bytes, joined, lowFirst, utf8 } from "./bytes.ts";
import { byte, type Fields, flat, int, long, short, table } from "./flat.ts";

/** A column, and what the rows of a batch have of it. */
export type Column = {
    readonly name?: string;
    /** The number of its type in the format, and what else is to be said of the type. */
    readonly type: number;
    readonly about?: Fields;
    readonly length: number;
    readonly gaps?: number;
    readonly parts: readonly Bytes[];
    /** How many of its parts are there for views. */
    readonly more?: number;
    readonly fields?: readonly Column[];
    /** The name of a type that somebody has added to those of the format. */
    readonly added?: string;
    /** The number of the dictionary in which its values are. The parts have their places there. */
    readonly dictionary?: number;
};

/** A dictionary, or something that is added to it. */
export type Words = { readonly id: number; readonly isMore?: boolean; readonly values: Column };

export type Written = {
    readonly isStream?: boolean;
    /** Packs a part: with LZ4, or with ZSTD. */
    readonly pack?: { readonly way: "lz4" | "zstd"; readonly packed: (bytes: Bytes) => Uint8Array };
    /** What stands before a batch. */
    readonly words?: readonly (readonly Words[])[];
    /** Whether the highest byte of a number comes first. */
    readonly isHighFirst?: boolean;
    /** Whether it is as it was before 2019, without a mark before each message. */
    readonly isOld?: boolean;
};

/** Whole numbers of 32 bits with a sign, for the places in a dictionary. */
const INT32 = table({ 0: int(32), 1: byte(1) });

const fieldOf = ({ name = "", type, about = table(), fields = [], added, dictionary }: Column): Fields =>
    table({
        0: name,
        1: byte(1),
        2: byte(type),
        3: about,
        4: dictionary === undefined ? undefined : table({ 0: long(dictionary), 1: INT32 }),
        5: fields.map(fieldOf),
        6: added === undefined ? undefined : [table({ 0: "ARROW:extension:name", 1: added })],
    });

/** Every column with those that are in it, in the order of the format. Those of a dictionary's values aren't there. */
const allIn = (columns: readonly Column[]): Column[] =>
    columns.flatMap((column) => [column, ...(column.dictionary === undefined ? allIn(column.fields ?? []) : [])]);

/** A message: what it says, and the bytes of the values behind it. */
function messageOf(kind: number, content: Fields, body: Bytes, { isOld }: Written): Bytes {
    const said = flat(table({ 0: short(4), 1: byte(kind), 2: content, 3: long(body.length) }));
    const mark = isOld ? [] : [255, 255, 255, 255];
    // The body begins at a multiple of eight.
    const gap = new Uint8Array(isOld ? 4 : 0);
    return joined([mark, lowFirst(said.length + gap.length, 4), said, gap, body]);
}

function batchOf(columns: readonly Column[], length: number, { pack }: Written): { said: Fields; body: Bytes } {
    const all = allIn(columns);
    const parts: Bytes[] = [];
    const places: Bytes[] = [];
    let at = 0;
    for (const part of all.flatMap((column) => column.parts)) {
        const written = pack ? joined([lowFirst(part.length, 8), pack.packed(part)]) : part;
        places.push(lowFirst(at, 8), lowFirst(written.length, 8));
        const gap = new Uint8Array((8 - (written.length % 8)) % 8);
        parts.push(written, gap);
        at += written.length + gap.length;
    }
    const nodes = joined(all.flatMap((column) => [lowFirst(column.length, 8), lowFirst(column.gaps ?? 0, 8)]));
    const counts = all.flatMap(({ more }) => (more === undefined ? [] : [lowFirst(more, 8)]));
    const said = table({
        0: long(length),
        1: { count: all.length, bytes: nodes },
        2: { count: places.length / 2, bytes: joined(places) },
        3: pack && table({ 0: byte(pack.way === "zstd" ? 1 : 0) }),
        4: counts.length ? { count: counts.length, bytes: joined(counts) } : undefined,
    });
    return { said, body: joined(parts) };
}

export function arrow(batches: readonly (readonly Column[])[], options: Written = {}): Bytes {
    const schema = table({ 0: short(options.isHighFirst ? 1 : 0), 1: batches[0].map(fieldOf) });
    const start = options.isStream ? new Uint8Array(0) : utf8("ARROW1\0\0");
    const parts = [start, messageOf(1, schema, new Uint8Array(0), options)];
    const places: { dictionaries: Bytes[]; rows: Bytes[] } = { dictionaries: [], rows: [] };
    const add = (list: Bytes[], message: Bytes, body: Bytes) => {
        const at = parts.reduce((length, part) => length + part.length, 0);
        list.push(joined([lowFirst(at, 8), lowFirst(message.length - body.length, 8), lowFirst(body.length, 8)]));
        parts.push(message);
    };
    for (const [index, columns] of batches.entries()) {
        for (const { id, isMore, values } of options.words?.[index] ?? []) {
            const { said, body } = batchOf([values], values.length, options);
            const content = table({ 0: long(id), 1: said, 2: byte(isMore ? 1 : 0) });
            add(places.dictionaries, messageOf(2, content, body, options), body);
        }
        const { said, body } = batchOf(columns, columns[0].length, options);
        add(places.rows, messageOf(3, said, body, options), body);
    }
    parts.push(joined([options.isOld ? [] : [255, 255, 255, 255], [0, 0, 0, 0]]));
    if (options.isStream) return joined(parts);
    const { dictionaries, rows } = places;
    const listOf = (list: Bytes[]) => ({ count: list.length, bytes: joined(list) });
    const footer = flat(table({ 0: short(4), 1: schema, 2: listOf(dictionaries), 3: listOf(rows) }));
    return joined([...parts, footer, lowFirst(footer.length, 4), utf8("ARROW1")]);
}

/** Bits as the format has them, the lowest first. */
export function bits(values: readonly (number | boolean)[]): Bytes {
    const bytes = new Uint8Array(Math.ceil(values.length / 8));
    for (const [index, value] of values.entries()) if (value) bytes[index >> 3] |= 1 << (index & 7);
    return bytes;
}

export const numbers = (values: readonly (number | bigint)[], width: number): Bytes =>
    joined(values.map((value) => lowFirst(value, width)));
