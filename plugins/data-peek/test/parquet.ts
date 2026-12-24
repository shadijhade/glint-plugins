// Writes Parquet files for the tests, in all ways that the plugin reads.

import { type Bytes, groups, joined, lowFirst, utf8 } from "./bytes.ts";
import { plain, type Raw, runs, written } from "./parquet-values.ts";

/** The physical types by their numbers in the format, the ways to write their values, and the ways to pack pages. */
export const TYPE = { boolean: 0, int32: 1, int64: 2, int96: 3, float: 4, double: 5, bytes: 6, fixed: 7 };
export const WAY = { plain: 0, runs: 3, deltas: 5, lengths: 6, beginnings: 7, split: 9 };
export const CODEC = { snappy: 1, gzip: 2, lzo: 3, brotli: 4, hadoop: 5, zstd: 6, lz4: 7 };

/** What the first version of the format says of texts and of lists. Files still have it. */
export const TEXT = { kind: TYPE.bytes, converted: 0 };
export const LIST = { converted: 3 };

/**
 * A column, or what is in one. `kind` is the number of its physical type, and what is nested has `parts` in its place.
 */
export type Field = {
    name: string;
    often?: "optional" | "repeated";
    kind?: number;
    length?: number;
    /** What is said of its type: a number in older files, and a struct in newer ones. */
    converted?: number;
    logical?: Thrift;
    digits?: readonly [all: number, behindPoint: number];
    parts?: readonly Field[];
    /** How its values are written, by the number of the format. */
    way?: number;
    /** The least and the greatest value, if the file says them. */
    ends?: readonly [least: Bytes, greatest: Bytes];
};

export type Value = Raw | null | undefined | readonly Value[] | { readonly [name: string]: Value };

type Pack = (bytes: Bytes) => Uint8Array | Promise<Uint8Array>;

type Options = {
    /** Whether the pages are those of the second version. */
    isNew?: boolean;
    hasDictionary?: boolean;
    codec?: number;
    pack?: Pack;
    rowsInGroup?: number;
    rowsInPage?: number;
    /** The program that is said to have written the file. */
    writer?: string;
};

type Thrift = { readonly type: number; readonly bytes: Bytes };

const signed = (number: number | bigint): number[] => groups((BigInt(number) << 1n) ^ (BigInt(number) >> 63n));
const whole = (number: number): Thrift => ({ type: 6, bytes: joined([signed(number)]) });
const small = (number: number): Thrift => ({ type: 5, bytes: joined([signed(number)]) });
export const flag = (is: boolean): Thrift => ({ type: is ? 1 : 2, bytes: new Uint8Array(0) });
const binary = (bytes: Uint8Array): Thrift => ({ type: 8, bytes: joined([groups(bytes.length), bytes]) });

const listed = (items: readonly Thrift[]): Thrift => {
    const type = items[0]?.type ?? 12;
    const head = items.length < 15 ? [(items.length << 4) | type] : [0xf0 | type, ...groups(items.length)];
    return { type: 9, bytes: joined([head, ...items.map(({ bytes }) => bytes)]) };
};

/** A struct from its fields by their numbers. Those that aren't there are left out. */
export function struct(fields: Record<number, Thrift | undefined>): Thrift {
    const parts: (Uint8Array | number[])[] = [];
    let last = 0;
    for (const [key, field] of Object.entries(fields)) {
        if (!field) continue;
        const number = Number(key);
        const isNear = number - last < 16;
        parts.push(isNear ? [((number - last) << 4) | field.type] : [field.type, ...signed(number)], field.bytes);
        last = number;
    }
    return { type: 12, bytes: joined([...parts, [0]]) };
}

/** The values of an innermost column, with their levels. */
type Column = { field: Field; path: string[]; most: Levels; entries: ({ value?: Raw } & Levels)[] };
type Levels = { definition: number; repetition: number };

export async function parquet(
    fields: readonly Field[],
    rows: readonly { readonly [name: string]: Value }[],
    options: Options = {},
): Promise<Bytes> {
    const parts: Uint8Array[] = [utf8("PAR1")];
    let at = 4;
    const groupsOfRows: Thrift[] = [];
    const perGroup = options.rowsInGroup ?? Math.max(rows.length, 1);
    for (let from = 0; from < rows.length; from += perGroup) {
        const some = rows.slice(from, from + perGroup);
        const chunks: Thrift[] = [];
        for (const column of columnsOf(fields, some)) {
            const { bytes, dictionary, about } = await chunkOf(column, options);
            const [start, values] = [at, at + dictionary];
            at += bytes.length;
            parts.push(bytes);
            chunks.push(
                struct({
                    2: whole(start),
                    3: struct({ ...about, 9: whole(values), 11: dictionary ? whole(start) : undefined }),
                }),
            );
        }
        groupsOfRows.push(struct({ 1: listed(chunks), 2: whole(at), 3: whole(some.length) }));
    }
    const schema = [struct({ 4: binary(utf8("schema")), 5: small(fields.length) }), ...fields.flatMap(elementsOf)];
    const end = struct({
        1: small(1),
        2: listed(schema),
        3: whole(rows.length),
        4: listed(groupsOfRows),
        6: binary(utf8(options.writer ?? "a test")),
    });
    return joined([...parts, end.bytes, lowFirst(end.bytes.length, 4), utf8("PAR1")]);
}

/** A file with one row of 40 texts, "text 0." and so on. The length of one of them is wrong. */
export async function wideWithFault(): Promise<Bytes> {
    const fields = Array.from({ length: 40 }, (_, n) => ({ name: `c${n}`, ...TEXT }));
    const bytes = await parquet(fields, [Object.fromEntries(fields.map(({ name }, n) => [name, utf8(`text ${n}.`)]))]);
    const place = new TextDecoder("latin1").decode(bytes).indexOf("text 30.");
    bytes.fill(0xff, place - 4, place);
    return bytes;
}

function elementsOf(field: Field): Thrift[] {
    const { name, often, kind, length, converted, logical, digits, parts } = field;
    const element = struct({
        1: kind === undefined ? undefined : small(kind),
        2: length === undefined ? undefined : small(length),
        3: small(often === "repeated" ? 2 : often === "optional" ? 1 : 0),
        4: binary(utf8(name)),
        5: parts ? small(parts.length) : undefined,
        6: converted === undefined ? undefined : small(converted),
        7: digits && small(digits[1]),
        8: digits && small(digits[0]),
        10: logical,
    });
    return [element, ...(parts ?? []).flatMap(elementsOf)];
}

/** Takes rows apart into their innermost columns, as the Dremel paper describes it. */
function columnsOf(fields: readonly Field[], rows: readonly { readonly [name: string]: Value }[]): Column[] {
    const columns: Column[] = [];
    const add = (field: Field, path: string[], around: Levels): void => {
        const most = {
            definition: around.definition + (field.often ? 1 : 0),
            repetition: around.repetition + (field.often === "repeated" ? 1 : 0),
        };
        if (field.parts) for (const part of field.parts) add(part, [...path, field.name], most);
        else columns.push({ field, path: [...path, field.name], most, entries: [] });
    };
    for (const field of fields) add(field, [], { definition: 0, repetition: 0 });

    let next = 0;
    /** Adds a value to the columns below a field, which come next. `depth` counts the lists around it. */
    const shred = (field: Field, value: Value, levels: Levels, depth: number): void => {
        const hasNone = value === null || value === undefined;
        const items = Array.isArray(value) ? value : hasNone ? [] : [value];
        const first = next;
        if (items.length === 0) {
            const skip = ({ parts }: Field): void => {
                if (parts) parts.forEach(skip);
                else columns[next++].entries.push({ ...levels });
            };
            skip(field);
        }
        const inside = depth + (field.often === "repeated" ? 1 : 0);
        for (const [index, item] of items.entries()) {
            next = first;
            const own = {
                definition: levels.definition + (field.often ? 1 : 0),
                repetition: index === 0 ? levels.repetition : inside,
            };
            if (field.parts) for (const part of field.parts) shred(part, item[part.name], own, inside);
            else columns[next++].entries.push({ value: item, ...own });
        }
    };
    for (const row of rows) {
        next = 0;
        for (const field of fields) shred(field, row[field.name], { definition: 0, repetition: 0 }, 0);
    }
    return columns;
}

/** The pages of a column. If it has a dictionary, that is the first one. */
async function chunkOf({ field, path, most, entries }: Column, options: Options) {
    const { codec = 0, pack = asItIs, hasDictionary = false } = options;
    const { kind = 6, way = 0 } = field;
    // They stand in the heads of the pages, too.
    const statistics = field.ends && struct({ 5: binary(field.ends[1]), 6: binary(field.ends[0]) });
    const places = new Map(hasDictionary ? valuesIn(entries).map((value) => [keyOf(value), value]) : []);
    const keys = [...places.keys()];
    const width = widthOf(Math.max(keys.length - 1, 0));
    const contentOf = (values: readonly Raw[]): Bytes => {
        if (!hasDictionary) return written(way, kind, values);
        const numbers = values.map((value) => keys.indexOf(keyOf(value)));
        return joined([[width], runs(numbers, width)]);
    };

    const pages: Uint8Array[] = [];
    if (hasDictionary) {
        const bytes = plain(kind, [...places.values()]);
        const body = await pack(bytes);
        const about = struct({ 1: small(keys.length), 2: small(0) });
        pages.push(struct({ 1: small(2), 2: small(bytes.length), 3: small(body.length), 7: about }).bytes, body);
    }
    const dictionary = pages.reduce((length, page) => length + page.length, 0);
    for (const some of pagesOf(entries, options.rowsInPage ?? Infinity)) {
        const by = small(hasDictionary ? 8 : way);
        const page = { entries: some, most, content: contentOf(valuesIn(some)), by, statistics };
        pages.push(...(options.isNew ? await newPage(page, codec !== 0, pack) : await oldPage(page, pack)));
    }
    const bytes = joined(pages);
    const about = {
        1: small(kind),
        2: listed([small(way)]),
        3: listed(path.map((name) => binary(utf8(name)))),
        4: small(codec),
        5: whole(entries.length),
        6: whole(bytes.length),
        7: whole(bytes.length),
        12: statistics,
    };
    return { bytes, dictionary, about };
}

const asItIs = (bytes: Bytes): Uint8Array => bytes;

/** How many bits a number has. */
const widthOf = (number: number): number => 32 - Math.clz32(number);

const valuesIn = (entries: Column["entries"]): Raw[] =>
    entries.flatMap(({ value }) => (value === undefined ? [] : [value]));

/** The entries of a page, their values as they are written, and the number of the way that this was done in. */
type Page = { entries: Column["entries"]; most: Levels; content: Bytes; by: Thrift; statistics?: Thrift };

/** The levels of a page. Where all of them are 0, it has none. */
const levelsOf = ({ entries, most }: Page, name: keyof Levels): Bytes =>
    most[name] === 0
        ? new Uint8Array(0)
        : runs(
              entries.map((entry) => entry[name]),
              widthOf(most[name]),
          );

/** A page of the first version, whose levels are packed with the values. */
async function oldPage(page: Page, pack: Pack): Promise<Uint8Array[]> {
    const parts = [levelsOf(page, "repetition"), levelsOf(page, "definition")].filter(({ length }) => length > 0);
    const bytes = joined([...parts.flatMap((part) => [lowFirst(part.length, 4), part]), page.content]);
    const body = await pack(bytes);
    const count = small(page.entries.length);
    const about = struct({ 1: count, 2: page.by, 3: small(3), 4: small(3), 5: page.statistics });
    return [struct({ 1: small(0), 2: small(bytes.length), 3: small(body.length), 5: about }).bytes, body];
}

/** A page of the second version, whose levels stand before what is packed. */
async function newPage(page: Page, isPacked: boolean, pack: Pack): Promise<Uint8Array[]> {
    const { entries, content, by, statistics } = page;
    const [repetitions, definitions] = [levelsOf(page, "repetition"), levelsOf(page, "definition")];
    const body = await pack(content);
    const size = repetitions.length + definitions.length;
    const about = struct({
        1: small(entries.length),
        2: small(entries.length - valuesIn(entries).length),
        3: small(entries.filter(({ repetition }) => repetition === 0).length),
        4: by,
        5: small(definitions.length),
        6: small(repetitions.length),
        7: flag(isPacked),
        8: statistics,
    });
    const head = struct({ 1: small(3), 2: small(size + content.length), 3: small(size + body.length), 8: about });
    return [head.bytes, repetitions, definitions, body];
}

const keyOf = (value: Raw): string => `${typeof value}${value instanceof Uint8Array ? value.join() : String(value)}`;

/** The entries in pages, each of which begins with a row. */
function pagesOf(entries: Column["entries"], rows: number): Column["entries"][] {
    const pages: Column["entries"][] = [];
    let begun = 0;
    for (const entry of entries) {
        if (entry.repetition === 0) {
            if (begun % rows === 0 || begun === 0) pages.push([]);
            begun += 1;
        }
        pages[pages.length - 1].push(entry);
    }
    return pages;
}
