// Takes the cells of a column out of the portions in which its pages are read, so many rows at a time.

import { broken } from "../../data/broken.ts";
import { type Cell, weightOf } from "../../data/values.ts";
import type { Portion } from "./pages.ts";

export type Taker = {
    /**
     * Reads on until so many rows are there as a whole, or fewer of them if they are long. It gives how many there are,
     * which is one at least.
     */
    readonly load: (rows: number) => Promise<number>;
    readonly take: (rows: number) => Cell[];
};

/** Takes a column that isn't nested. If its cells take more bytes in memory than `most`, there are enough of them. */
export function flatTaker(portions: AsyncIterator<Portion>, most: number): Taker {
    const cells: Cell[] = [];
    return {
        async load(rows) {
            for (let weight = 0; cells.length === 0 || (cells.length < rows && weight < most);) {
                const { value, done } = await portions.next();
                if (done) throw broken();
                weight += weightOf(value.cells);
                cells.push(...value.cells);
            }
            return Math.min(rows, cells.length);
        },
        take: (rows) => cells.splice(0, rows),
    };
}
