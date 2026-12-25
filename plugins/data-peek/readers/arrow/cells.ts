// Reads the cells of an Arrow column from its parts.

import { broken } from "../../data/broken.ts";
import { cut, viewOf } from "../../data/bytes.ts";
import type { Cell } from "../../data/values.ts";
import { numberAt } from "./flat.ts";
import { listsOf, structsOf, unionOf } from "./nested.ts";
import type { Part } from "./parts.ts";
import type { Layout } from "./types.ts";
import type { Vector } from "./vectors.ts";

/** Gives the values of the dictionary with this number. */
export type Dictionaries = (id: number) => Promise<readonly Cell[]>;

/** The cells from one place up to another. */
export async function cellsOf(vector: Vector, from: number, to: number, dictionaries: Dictionaries): Promise<Cell[]> {
    // Where there is nothing, even the places between the values can be missing.
    if (from === to) return [];
    if (!(from >= 0 && from < to && to <= vector.length)) throw broken();
    const { field, parts, hasGaps } = vector;
    const count = to - from;
    const isThere = hasGaps ? await bitsOf(parts[0], from, count) : () => true;
    if (!field.dictionary) {
        const cells = await valuesOf(vector, field.layout, from, count, isThere, dictionaries);
        return hasGaps ? made(count, (index) => (isThere(index) ? cells[index] : null)) : cells;
    }
    const { id, places } = field.dictionary;
    const found = await valuesOf(vector, places, from, count, isThere, dictionaries);
    const values = await dictionaries(id);
    return made(count, (index) => {
        if (!isThere(index)) return null;
        const place = Number(found[index]);
        if (!(place >= 0 && place < values.length)) throw broken();
        return values[place];
    });
}

/** So many cells, each by its number. */
export function made(count: number, cellAt: (index: number) => Cell): Cell[] {
    const cells: Cell[] = Array(count);
    for (let index = 0; index < count; index += 1) cells[index] = cellAt(index);
    return cells;
}

/** The values as they lie there. Where none is, there can be anything. */
async function valuesOf(
    vector: Vector,
    layout: Layout,
    from: number,
    count: number,
    isThere: (index: number) => boolean,
    dictionaries: Dictionaries,
): Promise<Cell[]> {
    const { parts, fields } = vector;
    switch (layout.kind) {
        case "nothing":
            return made(count, () => null);
        case "bits":
            return made(count, await bitsOf(parts[1], from, count));
        case "fixed": {
            const { width, cellOf } = layout;
            const view = viewOf(await parts[1](from * width, count * width));
            return made(count, (index) => cellOf(view, index * width));
        }
        case "bytes": {
            const places = await numbersOf(parts[1], layout.width, from, count + 1);
            const [first] = places;
            const bytes = await parts[2](first, places[count] - first);
            return made(count, (index) => layout.cellOf(cut(bytes, places[index] - first, places[index + 1] - first)));
        }
        case "views":
            return viewed(parts, layout.cellOf, from, count, isThere);
        case "struct":
            return structsOf(fields, from, count, dictionaries);
        case "union":
            return unionOf(vector, layout, from, count, dictionaries);
        case "runs":
            return repeated(fields, from, count, dictionaries);
        default:
            return listsOf(vector, layout, from, count, dictionaries);
    }
}

/** Bits, of which the lowest one in a byte comes first. */
async function bitsOf(part: Part, from: number, count: number): Promise<(index: number) => boolean> {
    const first = from >> 3;
    const bytes = await part(first, ((from + count + 7) >> 3) - first);
    const skipped = from - first * 8;
    return (index) => ((bytes[(skipped + index) >> 3] >> ((skipped + index) & 7)) & 1) === 1;
}

/** Whole numbers with so many bytes each. */
export async function numbersOf(part: Part, width: 1 | 4 | 8, from: number, count: number): Promise<number[]> {
    const view = viewOf(await part(from * width, count * width));
    return Array.from({ length: count }, (_, index) => numberAt(view, index * width, width));
}

/** Texts and bytes of which each has 16 bytes: its length, and either itself or the part and the place where it is. */
async function viewed(
    parts: readonly Part[],
    cellOf: (bytes: Uint8Array) => Cell,
    from: number,
    count: number,
    isThere: (index: number) => boolean,
): Promise<Cell[]> {
    const [, views, ...others] = parts;
    const bytes = await views(from * 16, count * 16);
    const view = viewOf(bytes);
    const cells: Cell[] = made(count, () => null);
    for (let index = 0; index < count; index += 1) {
        if (!isThere(index)) continue;
        const at = index * 16;
        const length = view.getInt32(at, true);
        if (length <= 12) {
            cells[index] = cellOf(cut(bytes, at + 4, at + 4 + length));
            continue;
        }
        const part = others[view.getInt32(at + 8, true)];
        if (!part) throw broken();
        cells[index] = cellOf(await part(view.getInt32(at + 12, true), length));
    }
    return cells;
}

/**
 * Values that come several times in a row. The first field says where the last one of each is, and the second has it.
 */
async function repeated(
    [ends, values]: readonly Vector[],
    from: number,
    count: number,
    dictionaries: Dictionaries,
): Promise<Cell[]> {
    const endsOf = async (run: number, next: number) => (await cellsOf(ends, run, next, dictionaries)).map(Number);
    const runOf = async (row: number) => {
        let [low, high] = [0, ends.length];
        while (low < high) {
            const middle = (low + high) >> 1;
            const [end] = await endsOf(middle, middle + 1);
            if (end > row) high = middle;
            else low = middle + 1;
        }
        return low;
    };
    const first = await runOf(from);
    const last = await runOf(from + count - 1);
    if (!(first <= last && last < ends.length)) throw broken();
    const all = await endsOf(first, last + 1);
    const cells = await cellsOf(values, first, last + 1, dictionaries);
    let run = 0;
    return made(count, (index) => {
        while (all[run] <= from + index) run += 1;
        return cells[run];
    });
}
