// Sorts by numbers, and looks up in what is sorted.

import type { Numbers } from "./model.ts";

/** Where each key begins among all `keys` in order, which are below `most`. The last number is how many there are. */
export function beginsOf(keys: Numbers, most: number): Numbers {
    const begins = new Uint32Array(most + 1);
    for (let at = 0; at < keys.length; at += 1) begins[keys[at] + 1] += 1;
    for (let key = 0; key < most; key += 1) begins[key + 1] += begins[key];
    return begins;
}

/** The numbers in `order`, or all from 0 on, by their `keys`, which are below `most`. Equal ones stay as they stand. */
export function sortedBy(keys: Numbers, order: Numbers | undefined, most: number): Numbers {
    const begins = beginsOf(keys, most);
    const sorted = new Uint32Array(keys.length);
    for (let at = 0; at < keys.length; at += 1) {
        const number = order ? order[at] : at;
        sorted[begins[keys[number]]++] = number;
    }
    return sorted;
}

/** Where the first of the `sorted` numbers stands that isn't below `least`. */
export function firstFrom(sorted: Numbers, least: number): number {
    let [from, to] = [0, sorted.length];
    while (from < to) {
        const middle = (from + to) >> 1;
        if (sorted[middle] < least) from = middle + 1;
        else to = middle;
    }
    return from;
}
