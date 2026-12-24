// Chooses which messages a list shows: those that have the words that somebody looks for, in the order that they want.

import { app } from "glint";
import { finder } from "../text/search.ts";
import type { Entry } from "./entries.ts";

export type Order = "newest" | "oldest" | "largest" | "sender" | "subject";

type Compare = (one: Entry, other: Entry) => number;

function comparedBy(order: Order): Compare {
    const { compare } = new Intl.Collator(app.language, { numeric: true, sensitivity: "base" });
    switch (order) {
        case "newest":
            return byDate(-1);
        case "oldest":
            return byDate(1);
        case "largest":
            return (one, other) => other.size - one.size;
        case "sender":
            return (one, other) => compare(one.from, other.from);
        case "subject":
            return (one, other) => compare(one.subject, other.subject);
    }
}

/** Those without a date stand at the end, whichever of the others come first. */
const byDate =
    (sign: number): Compare =>
    ({ sent: one = NaN }, { sent: other = NaN }) =>
        sign * (one - other) || Number(isNaN(one)) - Number(isNaN(other));

/** The first `most` messages that have all the `words`, in this `order`, and how many there are in all. */
export function select(
    entries: readonly Entry[],
    words: string,
    order: Order,
    most: number,
): { rows: Entry[]; count: number } {
    const isFound = finder(words);
    const compare = comparedBy(order);
    let rows: Entry[] = [];
    /** The last one of the first `most` so far. What comes behind it needn't be sorted. */
    let last: Entry | undefined;
    let count = 0;
    for (const entry of entries) {
        if (!isFound(entry.subject, entry.from, entry.to, entry.address, entry.labels)) continue;
        count += 1;
        if (last && compare(entry, last) >= 0) continue;
        rows.push(entry);
        if (rows.length < most * 2) continue;
        rows = rows.sort(compare).slice(0, most);
        last = rows[most - 1];
    }
    return { rows: rows.sort(compare).slice(0, most), count };
}
