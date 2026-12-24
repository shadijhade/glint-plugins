// Finds places by where they are as seen from above, among millions of them.

import type { Numbers } from "../model/model.ts";
import { beginsOf, sortedBy } from "../model/sorted.ts";

/** Places in the cells of a grid that has about as many of these. */
export class Grid {
    /** How many cells there are along each side. */
    readonly #size: number;
    /** The numbers of the places cell by cell, and where in them each cell begins. */
    readonly #order: Numbers;
    readonly #begins: Numbers;
    /** In which column and in which row of cells a place is. */
    readonly #columnOf: (x: number) => number;
    readonly #rowOf: (y: number) => number;

    constructor(x: Float64Array, y: Float64Array) {
        const size = Math.ceil(Math.sqrt(x.length));
        this.#size = size;
        this.#columnOf = cellsAlong(x, size);
        this.#rowOf = cellsAlong(y, size);
        const cells = new Uint32Array(x.length);
        for (let at = 0; at < cells.length; at += 1) cells[at] = this.#rowOf(y[at]) * size + this.#columnOf(x[at]);
        this.#order = sortedBy(cells, undefined, size * size);
        this.#begins = beginsOf(cells, size * size);
    }

    /** Calls `each` with the numbers of all places between these sides, and with those of some next to them. */
    forEachIn(left: number, right: number, top: number, bottom: number, each: (number: number) => void): void {
        const [first, last] = [this.#columnOf(left), this.#columnOf(right)];
        const lowest = this.#rowOf(bottom);
        for (let row = this.#rowOf(top); row <= lowest; row += 1) {
            const end = this.#begins[row * this.#size + last + 1];
            for (let at = this.#begins[row * this.#size + first]; at < end; at += 1) each(this.#order[at]);
        }
    }
}

/** Gives the cell that a place is in, of `size` ones between the first and the last of the `places`. */
function cellsAlong(places: Float64Array, size: number): (place: number) => number {
    let [low, high] = [Infinity, -Infinity];
    for (const place of places) {
        low = Math.min(low, place);
        high = Math.max(high, place);
    }
    const perUnit = high > low ? size / (high - low) : 0;
    return (place) => Math.min(Math.max(Math.trunc((place - low) * perUnit), 0), size - 1);
}
