// Rows that are held in memory, and found there by a key.

import type { Memory } from "../data/memory.ts";
import { ENTRY, type Key, keyOfAll, type Row, weightOfCell } from "../data/values.ts";
import type { Side } from "./conditions.ts";

/** Finds rows by their numbers. With -1 there are no more. */
export type Held = {
    /** The first row with a key, and the next one that has the same. */
    readonly first: (key?: Key) => number;
    readonly next: (index: number) => number;
};

/** What finds the key of a row. There is none where a value is missing: nothing is equal to that. */
export type KeyFor = (row: Row) => Key | undefined;

export function keyOfSides(sides: readonly Side[]): KeyFor {
    return (row) => {
        const values = sides.map((side) => side.value(row));
        return values.includes(null) ? undefined : keyOfAll(values);
    };
}

/** Holds rows. Without `keyOf`, each of them is found, whatever the key. */
export function hold(rows: readonly Row[], memory: Memory, keyOf?: KeyFor): Held {
    if (!keyOf) {
        const from = (index: number) => (index < rows.length ? index : -1);
        return { first: () => from(0), next: (index) => from(index + 1) };
    }
    const found = new Map<Key, number>();
    const next = new Int32Array(rows.length).fill(-1);
    // It begins with the last one, so that those with the same key are found in their order.
    for (let index = rows.length - 1; index >= 0; index -= 1) {
        const key = keyOf(rows[index]);
        if (key === undefined) continue;
        const later = found.get(key);
        if (later === undefined) memory.grow(ENTRY + weightOfCell(key));
        next[index] = later ?? -1;
        found.set(key, index);
    }
    return {
        first: (key) => (key === undefined ? -1 : (found.get(key) ?? -1)),
        next: (index) => next[index],
    };
}
