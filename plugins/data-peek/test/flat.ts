// Writes tables of flatbuffers, in which an Arrow file says what is in it.

import { type Bytes, lowFirst, utf8 } from "./bytes.ts";

/** What stands in a field of a table: a number of so many bytes, a text, another table, some tables, or bytes. */
type Held = Numeral | string | Fields | readonly Fields[] | Elements;
type Numeral = { readonly number: number | bigint; readonly width: 1 | 2 | 4 | 8 };
/** The bytes of so many elements that lead nowhere. */
type Elements = { readonly count: number; readonly bytes: Uint8Array };
/** The fields of a table by their numbers. What isn't there is as the format has it without being told. */
export type Fields = { readonly fields: { readonly [number: number]: Held | undefined } };

export const table = (fields: Fields["fields"] = {}): Fields => ({ fields });
export const byte = (number: number): Numeral => ({ number, width: 1 });
export const short = (number: number): Numeral => ({ number, width: 2 });
export const int = (number: number): Numeral => ({ number, width: 4 });
export const long = (number: number | bigint): Numeral => ({ number, width: 8 });

/** The bytes of a table and of all that it leads to. Everything in them begins at a multiple of eight. */
export function flat(root: Fields): Bytes {
    const out: number[] = [];
    const put = (at: number, bytes: Uint8Array) => out.splice(at, bytes.length, ...bytes);
    const room = (size: number): number => {
        const at = Math.ceil(out.length / 8) * 8;
        while (out.length < at + size) out.push(0);
        return at;
    };
    /** Writes something at the end, and at `from` how far away that is. */
    const lead = (from: number, held: Exclude<Held, Numeral>) => put(from, lowFirst(placeOf(held) - from, 4));

    function placeOf(held: Exclude<Held, Numeral>): number {
        if (typeof held === "string") return placeOf({ count: utf8(held).length, bytes: utf8(`${held}\0`) });
        if ("fields" in held) return placeOfTable(held);
        const bytes = "bytes" in held ? held.bytes : new Uint8Array(held.length * 4);
        // The elements begin at a multiple of eight, and the number of them stands right before.
        const at = room(8 + bytes.length) + 4;
        put(at, lowFirst("bytes" in held ? held.count : held.length, 4));
        put(at + 4, bytes);
        if (!("bytes" in held)) held.forEach((one, index) => lead(at + 4 + index * 4, one));
        return at;
    }

    function placeOfTable({ fields }: Fields): number {
        const count = Math.max(0, ...Object.keys(fields).map((number) => Number(number) + 1));
        // First comes a list that says where in the table each field is.
        const list = room(4 + count * 2);
        put(list, lowFirst(4 + count * 2, 2));
        put(list + 2, lowFirst(8 + count * 8, 2));
        const at = room(8 + count * 8);
        put(at, lowFirst(at - list, 4));
        for (let field = 0; field < count; field += 1) {
            const held = fields[field];
            if (held === undefined) continue;
            const place = 8 + field * 8;
            put(list + 4 + field * 2, lowFirst(place, 2));
            if (typeof held === "object" && "number" in held) put(at + place, lowFirst(held.number, held.width));
            else lead(at + place, held);
        }
        return at;
    }

    lead(room(4), root);
    room(0);
    return Uint8Array.from(out);
}
