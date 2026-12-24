// Puts the nested values of an Arrow file together as JSON.

import { tooLarge } from "../../data/broken.ts";
import { asKey, jsonOf } from "../../data/json.ts";
import type { Cell } from "../../data/values.ts";
import { cellsOf, type Dictionaries, made, numbersOf } from "./cells.ts";
import type { Layout } from "./types.ts";
import type { Vector } from "./vectors.ts";

/** How many items a list can have. All of them become one text. */
const MOST = 1 << 21;

type Lists = Extract<Layout, { kind: "list" | "map" | "listViews" | "fixedList" }>;
type Union = Extract<Layout, { kind: "union" }>;

/** The parts of some values as JSON, one text for each value and field. */
async function partsOf(fields: readonly Vector[], from: number, to: number, dictionaries: Dictionaries) {
    const parts: string[][] = [];
    for (const field of fields) parts.push((await cellsOf(field, from, to, dictionaries)).map(jsonOf));
    return parts;
}

export async function structsOf(
    fields: readonly Vector[],
    from: number,
    count: number,
    dictionaries: Dictionaries,
): Promise<Cell[]> {
    const names = fields.map(({ field }) => JSON.stringify(field.name));
    const parts = await partsOf(fields, from, from + count, dictionaries);
    return made(count, (index) => ({ json: `{${names.map((name, at) => `${name}:${parts[at][index]}`).join(",")}}` }));
}

/** Lists, and maps, whose items have two fields: a key and a value. */
export async function listsOf(
    vector: Vector,
    layout: Lists,
    from: number,
    count: number,
    dictionaries: Dictionaries,
): Promise<Cell[]> {
    const spans = await spansOf(vector, layout, from, count);
    const first = spans.reduce((least, [start]) => Math.min(least, start), Infinity);
    const last = spans.reduce((most, [, end]) => Math.max(most, end), first);
    const [items] = vector.fields;
    // Several rows are never so long together, only a single one can be.
    if (last - first > MOST) throw tooLarge();
    if (layout.kind !== "map") {
        const [texts] = await partsOf([items], first, last, dictionaries);
        return spans.map(([start, end]) => ({ json: `[${texts.slice(start - first, end - first).join(",")}]` }));
    }
    const [keys, values] = await partsOf(items.fields, first, last, dictionaries);
    const pairs = keys.map((key, index) => `${asKey(key)}:${values[index]}`);
    return spans.map(([start, end]) => ({ json: `{${pairs.slice(start - first, end - first).join(",")}}` }));
}

/** Where each list begins and ends among the items. */
async function spansOf({ parts }: Vector, layout: Lists, from: number, count: number): Promise<[number, number][]> {
    if (layout.kind === "fixedList") {
        const { length } = layout;
        return Array.from({ length: count }, (_, index) => [(from + index) * length, (from + index + 1) * length]);
    }
    if (layout.kind === "listViews") {
        const starts = await numbersOf(parts[1], layout.width, from, count);
        const lengths = await numbersOf(parts[2], layout.width, from, count);
        return starts.map((start, index) => [start, start + lengths[index]]);
    }
    const places = await numbersOf(parts[1], layout.width, from, count + 1);
    return places.slice(1).map((end, index) => [places[index], end]);
}

/** Values of which each is in one of the fields. The first part says in which, and the second where. */
export async function unionOf(
    { parts, fields }: Vector,
    { isDense, numbers }: Union,
    from: number,
    count: number,
    dictionaries: Dictionaries,
): Promise<Cell[]> {
    const types = await numbersOf(parts[0], 1, from, count);
    const places = isDense ? await numbersOf(parts[1], 4, from, count) : types.map((_, index) => from + index);
    const cells = made(count, () => null);
    for (const [number, field] of fields.entries()) {
        const own = [...types.keys()].filter((index) => types[index] === numbers[number]);
        if (own.length === 0) continue;
        const first = own.reduce((least, index) => Math.min(least, places[index]), Infinity);
        const last = own.reduce((most, index) => Math.max(most, places[index]), first);
        const values = await cellsOf(field, first, last + 1, dictionaries);
        for (const index of own) cells[index] = values[places[index] - first];
    }
    return cells;
}
