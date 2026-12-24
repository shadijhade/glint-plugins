// Reads flatbuffers, in which an Arrow file says what is in it. Tables have numbered fields, and those that have the
// value that everybody knows are left out.

import { broken } from "../../data/broken.ts";
import { utf8From, viewOf } from "../../data/bytes.ts";

/** A table: the bytes in which it is, and where it begins. */
export type Flat = { readonly view: DataView; readonly at: number };

/** The table that has all others. */
export function rootOf(bytes: Uint8Array): Flat {
    const view = viewOf(bytes);
    return { view, at: view.getUint32(0, true) };
}

/** Where a field stands, or 0 if it is left out. */
function placeOf({ view, at }: Flat, field: number): number {
    const places = at - view.getInt32(at, true);
    const place = 4 + field * 2;
    const offset = place < view.getUint16(places, true) ? view.getUint16(places + place, true) : 0;
    return offset && at + offset;
}

/** A whole number with so many bytes. */
export function numberIn(table: Flat, field: number, width: 1 | 2 | 4 | 8, otherwise = 0): number {
    const place = placeOf(table, field);
    return place ? numberAt(table.view, place, width) : otherwise;
}

export function numberAt(view: DataView, at: number, width: 1 | 2 | 4 | 8): number {
    switch (width) {
        case 1:
            return view.getInt8(at);
        case 2:
            return view.getInt16(at, true);
        case 4:
            return view.getInt32(at, true);
        case 8:
            return Number(view.getBigInt64(at, true));
    }
}

/** What is long stands elsewhere, and the field says how far away. */
const follow = (view: DataView, at: number): number => at + view.getUint32(at, true);

export function tableIn(table: Flat, field: number): Flat | undefined {
    const place = placeOf(table, field);
    return place ? { view: table.view, at: follow(table.view, place) } : undefined;
}

/** A list: how many things are in it, and where the first one stands. */
export function listIn(table: Flat, field: number): { length: number; start: number } {
    const place = placeOf(table, field);
    if (!place) return { length: 0, start: 0 };
    const at = follow(table.view, place);
    const length = table.view.getUint32(at, true);
    if (length > table.view.byteLength) throw broken();
    return { length, start: at + 4 };
}

export function tablesIn(table: Flat, field: number): Flat[] {
    const { view } = table;
    const { length, start } = listIn(table, field);
    return Array.from({ length }, (_, index) => ({ view, at: follow(view, start + index * 4) }));
}

export function textIn(table: Flat, field: number): string {
    const { length, start } = listIn(table, field);
    const { buffer, byteOffset } = table.view;
    return utf8From(new Uint8Array(buffer, byteOffset + start, length));
}
