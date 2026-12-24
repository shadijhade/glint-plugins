// Columns for the Arrow files of the tests, and what is read of them.

import type { Cell } from "../data/values.ts";
import { arrow, type Column, numbers, type Written } from "./arrow.ts";
import { type Bytes, utf8 } from "./bytes.ts";
import { byte, type Fields, int, table } from "./flat.ts";
import { opened } from "./open.ts";

/** Where a part would say which values are there, if all of them are. */
export const ALL = new Uint8Array(0);

export const integer = (width: number, isSigned = true): Fields =>
    table({ 0: int(width * 8), 1: byte(isSigned ? 1 : 0) });

/** Places between texts that follow one another. */
export const placesOf = (values: readonly string[]): Bytes => {
    const ends = values.map((_, index) => utf8(values.slice(0, index + 1).join("")).length);
    return numbers([0, ...ends], 4);
};
export const texts = (name: string, values: readonly string[]): Column => ({
    name,
    type: 5,
    length: values.length,
    parts: [ALL, placesOf(values), utf8(values.join(""))],
});
export const wholes = (name: string, values: readonly number[], width = 4): Column => ({
    name,
    type: 2,
    about: integer(width),
    length: values.length,
    parts: [ALL, numbers(values, width)],
});

export async function rowsIn(columns: readonly Column[], options?: Written): Promise<Cell[][]> {
    const { tables } = await opened("a.arrow", arrow([columns], options));
    return tables.a.rows;
}
