// Reads the rows of a SQLite table from the cells of its tree.

import { broken, tooLarge } from "../../data/broken.ts";
import { LARGEST } from "../../data/bytes.ts";
import { type Column, HEAVY, PIECE } from "../../data/table.ts";
import type { Cell, Row, Rows } from "../../data/values.ts";
import type { Database } from "./pages.ts";
import { cellsOf } from "./trees.ts";

/** A column, and where its values stand. */
export type Stored = {
    readonly column: Column;
    /** The number of its field in each record. Without one, its values are the numbers of the rows. */
    readonly field?: number;
    /** What it has in rows that were written before there was the column. */
    readonly preset: Cell;
};

/** What is wanted of a row: a field, and its place in what is given. */
type Wanted = Omit<Stored, "field"> & { readonly field: number; readonly to: number };

/**
 * The rows of a table with the values of some of its columns. A table in the tree of an index has no numbers of rows.
 */
export async function* readRows(database: Database, root: number, columns: readonly Stored[], isIndex: boolean): Rows {
    const wanted = columns
        .flatMap(({ field, ...stored }, to): Wanted[] => (field === undefined ? [] : [{ ...stored, field, to }]))
        .sort((a, b) => a.field - b.field);
    const numbers = columns.flatMap(({ field }, to) => (field === undefined ? [to] : []));
    let piece: Row[] = [];
    let weight = 0;
    for await (const { page, places } of cellsOf(database, root)) {
        for (const place of places) {
            const row: Row = Array(columns.length).fill(null);
            if (columns.length > 0) {
                const cell = cellAt(database, page, place, isIndex);
                for (const to of numbers) row[to] = cell.number;
                const needed = cell.isWhole ? 0 : neededOf(cell, wanted);
                const { view, start } = needed > cell.local ? await gather(database, cell, needed) : cell;
                fill(database, row, view, start, wanted);
                weight += Math.max(cell.local, needed);
            }
            piece.push(row);
            if (piece.length < PIECE && weight < HEAVY) continue;
            yield piece;
            piece = [];
            weight = 0;
        }
    }
    if (piece.length) yield piece;
}

/** A record in a cell. If it is long, only its beginning stands there, and the rest on other pages. */
type Record = {
    readonly view: DataView;
    readonly start: number;
    readonly size: number;
    readonly local: number;
    readonly isWhole: boolean;
    /** The number of the row, or 0 where rows have none. */
    readonly number: bigint;
};

function cellAt({ usable }: Database, view: DataView, place: number, isIndex: boolean): Record {
    const size = sizeAt(view, place);
    let start = place + widthAt(view, place);
    const number = isIndex ? 0n : wholeAt(view, start);
    if (!isIndex) start += widthAt(view, start);
    // These numbers are from the file format. Four rows of an index have to fit on a page.
    const most = isIndex ? Math.floor(((usable - 12) * 64) / 255) - 23 : usable - 35;
    const isWhole = size <= most;
    if (isWhole) return { view, start, size, local: size, isWhole, number };
    const least = Math.floor(((usable - 12) * 32) / 255) - 23;
    const fitting = least + ((size - least) % (usable - 4));
    return { view, start, size, local: fitting <= most ? fitting : least, isWhole, number };
}

/** How many bytes of a record the wanted values need. */
function neededOf({ view, start, local, size }: Record, wanted: readonly Wanted[]): number {
    const head = sizeAt(view, start);
    if (head > local) return size;
    const last = wanted.at(-1)?.field ?? -1;
    let type = start + widthAt(view, start);
    let needed = head;
    for (let field = 0; field <= last && type < start + head; field += 1) {
        needed += lengthOf(sizeAt(view, type));
        type += widthAt(view, type);
    }
    return Math.min(needed, size);
}

/** Puts the first bytes of a long record together. */
async function gather({ usable, count, portion, read }: Database, record: Record, needed: number) {
    const { view, start, local, size } = record;
    if (needed > count * usable) throw broken();
    if (needed > LARGEST) throw tooLarge();
    const all = new Uint8Array(needed);
    all.set(new Uint8Array(view.buffer, view.byteOffset + start, local));
    let filled = local;
    let next = view.getUint32(start + local);
    while (filled < needed) {
        // A chain that ends too early leads to page 0.
        if (next < 1 || next > count) throw broken();
        // The rest mostly lies on pages that follow one another, so that they can be read at once.
        const first = next;
        const length = Math.min(Math.ceil((needed - filled) / (usable - 4)), portion, count - first + 1);
        const pages = await read(Array.from({ length }, (_, index) => first + index));
        for (const [index, page] of pages.entries()) {
            if (first + index !== next) break;
            const part = new Uint8Array(page.buffer, page.byteOffset + 4, Math.min(usable - 4, needed - filled));
            all.set(part, filled);
            filled += part.length;
            next = page.getUint32(0);
        }
    }
    // Pages that go on behind the end of the record lead in a circle, or to those of another one.
    if (filled === size && next !== 0) throw broken();
    return { view: new DataView(all.buffer), start: 0 };
}

/** Puts the wanted values of a record into a row. First come the types of all its fields, and then their values. */
function fill(database: Database, row: Row, view: DataView, start: number, wanted: readonly Wanted[]): void {
    const end = start + sizeAt(view, start);
    let type = start + widthAt(view, start);
    let value = end;
    let at = 0;
    for (const { field, to, column, preset } of wanted) {
        for (; at < field && type < end; at += 1) {
            value += lengthOf(sizeAt(view, type));
            type += widthAt(view, type);
        }
        const found = type < end ? valueAt(database, view, value, sizeAt(view, type)) : preset;
        // A number without decimals is kept as a whole one, to save space.
        row[to] = column.affinity === "real" && typeof found === "bigint" ? Number(found) : found;
    }
}

/** How many bytes the values of the first types take. All others are texts or bytes. */
const LENGTHS = [0, 1, 2, 3, 4, 6, 8, 8, 0, 0];

const lengthOf = (type: number): number => (type < 12 ? (LENGTHS[type] ?? 0) : Math.floor((type - 12) / 2));

function valueAt({ textOf }: Database, view: DataView, at: number, type: number): Cell {
    switch (type) {
        case 0:
            return null;
        case 1:
            return BigInt(view.getInt8(at));
        case 2:
            return BigInt(view.getInt16(at));
        case 3:
            return BigInt((view.getInt8(at) << 16) | view.getUint16(at + 1));
        case 4:
            return BigInt(view.getInt32(at));
        case 5:
            return BigInt(view.getInt16(at) * 2 ** 32 + view.getUint32(at + 2));
        case 6:
            return view.getBigInt64(at);
        case 7:
            return view.getFloat64(at);
        case 8:
            return 0n;
        case 9:
            return 1n;
        case 10:
        case 11:
            throw broken();
    }
    const bytes = new Uint8Array(view.buffer, view.byteOffset + at, lengthOf(type));
    return type % 2 === 1 ? textOf(bytes) : bytes.slice();
}

/** How many bytes the number takes that stands here. All but the last one are above 127, and there are nine at most. */
function widthAt(view: DataView, at: number): number {
    let width = 1;
    while (width < 9 && view.getUint8(at + width - 1) > 127) width += 1;
    return width;
}

/** The number that stands here, for sizes and types, which are never too large for a `number`. */
function sizeAt(view: DataView, at: number): number {
    let size = 0;
    for (let index = at; ; index += 1) {
        const byte = view.getUint8(index);
        size = size * 128 + (byte & 127);
        if (byte < 128) return size;
        if (index === at + 7) throw broken();
    }
}

/** The number that stands here, with all its 64 bits. */
function wholeAt(view: DataView, at: number): bigint {
    const width = widthAt(view, at);
    if (width < 8) return BigInt(sizeAt(view, at));
    let whole = 0n;
    for (let index = 0; index < Math.min(width, 8); index += 1) {
        whole = (whole << 7n) | BigInt(view.getUint8(at + index) & 127);
    }
    // Only the ninth byte has eight bits of it.
    return width === 9 ? BigInt.asIntN(64, (whole << 8n) | BigInt(view.getUint8(at + 8))) : whole;
}
