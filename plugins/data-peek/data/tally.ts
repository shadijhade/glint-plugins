// Facts about the columns of a table: how much of each is empty, which values there are, and how often.

import { left } from "./memory.ts";
import type { Column } from "./table.ts";
import { type Cell, compare, ENTRY, type Key, keyOf, plain, type Row, weightOfCell } from "./values.ts";

/** What there is to say of a column after the rows that were counted. */
export type Tally = {
    readonly column: Column;
    readonly empty: number;
    /** How many different values it has. If they were too many to count, it has more than this. */
    readonly different: number;
    readonly isMore: boolean;
    readonly least: Cell;
    readonly greatest: Cell;
    /** The mean of its numbers, if it has any. */
    readonly mean?: number;
    /** The most frequent of the values that are there more than once, and how often each is. */
    readonly frequent: readonly Frequent[];
};

type Frequent = { readonly value: Cell; readonly count: number };

/** How many of the most frequent values there can be. */
const MOST_FREQUENT = 12;

/** About how many bytes all different values can take that are kept apart. They leave room for what reads the rows. */
const mostBytes = (): number => Math.min(64 * 2 ** 20, left() / 2);

/** The different values of a column, how often each of them came, and their places in these lists. */
type Different = { readonly values: Cell[]; readonly times: number[]; readonly places: Map<Key, number> };

/** About how many bytes a value takes in the lists, besides itself. */
const LISTED = ENTRY + 16;

/** What is kept of a column while its values are counted. */
type Counted = {
    empty: number;
    least: Cell;
    greatest: Cell;
    sum: number;
    numbers: number;
    /** There is nothing when they were too many. */
    found?: Different;
    different: number;
    bytes: number;
};

type Counter = {
    readonly add: (rows: readonly Row[]) => void;
    /** How many rows were counted. */
    readonly rows: () => number;
    readonly tallies: () => readonly Tally[];
};

/** Counts the values of columns, piece by piece. */
export function counterOf(columns: readonly Column[]): Counter {
    const all = columns.map((): Counted => ({
        empty: 0,
        least: null,
        greatest: null,
        sum: 0,
        numbers: 0,
        found: { values: [], times: [], places: new Map() },
        different: 0,
        bytes: 0,
    }));
    let rows = 0;

    /**
     * The column that needs the most memory has almost another value in each row, and nobody misses what is frequent.
     */
    function makeRoom(): void {
        const most = mostBytes();
        while (all.reduce((sum, { bytes }) => sum + bytes, 0) > most) {
            const greediest = all.reduce((most, one) => (one.bytes > most.bytes ? one : most));
            greediest.found = undefined;
            greediest.bytes = 0;
        }
    }

    return {
        add(piece) {
            for (const row of piece) for (const [column, counted] of all.entries()) count(counted, row[column]);
            rows += piece.length;
            makeRoom();
        },
        rows: () => rows,
        tallies: () => all.map((counted, column) => tallyFrom(columns[column], counted)),
    };
}

function count(to: Counted, cell: Cell): void {
    // An empty text is nothing to see, too.
    if (cell === null || cell === "") {
        to.empty += 1;
        return;
    }
    if (hasOrder(cell)) {
        if (to.least === null || compare(cell, to.least) < 0) to.least = cell;
        if (to.greatest === null || compare(cell, to.greatest) > 0) to.greatest = cell;
        const number = typeof cell === "boolean" ? undefined : plain(cell);
        if (typeof number === "number" || typeof number === "bigint") {
            to.sum += Number(number);
            to.numbers += 1;
        }
    }
    if (!to.found) return;
    const { values, times, places } = to.found;
    const key = keyOf(cell);
    const known = places.get(key);
    if (known !== undefined) {
        times[known] += 1;
        return;
    }
    places.set(key, values.length);
    values.push(cell);
    times.push(1);
    to.different += 1;
    to.bytes += LISTED + weightOfCell(cell) + (key === cell ? 0 : weightOfCell(key));
}

/** Whether one value can be less than another in a way that tells the person something. */
const hasOrder = (cell: Cell): boolean =>
    !(cell instanceof Uint8Array) && !(typeof cell === "object" && cell !== null && "json" in cell);

function tallyFrom(column: Column, { found, sum, numbers, ...counted }: Counted): Tally {
    return {
        column,
        ...counted,
        isMore: found === undefined,
        mean: numbers > 0 ? sum / numbers : undefined,
        frequent: found ? frequentOf(found) : [],
    };
}

function frequentOf({ values, times }: Different): Frequent[] {
    let places: number[] = [];
    /** How often one has to be there to be frequent, or more. */
    let least = 2;
    for (const [place, count] of times.entries()) {
        if (count < least) continue;
        places = [...places, place].sort((a, b) => times[b] - times[a]).slice(0, MOST_FREQUENT);
        if (places.length === MOST_FREQUENT) least = times[places[MOST_FREQUENT - 1]] + 1;
    }
    return places.map((place) => ({ value: values[place], count: times[place] }));
}
