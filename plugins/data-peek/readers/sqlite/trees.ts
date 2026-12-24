// The trees in which a SQLite database keeps its tables. Each page of one leads to those below it, or has the rows.

import { broken } from "../../data/broken.ts";
import type { Database } from "./pages.ts";

/** Cells that follow one another on a page. Each has a row, and begins at one of the `places`. */
type Cells = { readonly page: DataView; readonly places: readonly number[] };

/** What kinds of pages there are. A table without a rowid is kept in the tree of an index. */
const INNER_INDEX = 2;
const INNER_TABLE = 5;
const LEAF_INDEX = 10;
const LEAF_TABLE = 13;

/** How many pages can stand above one another. SQLite has this limit too. */
const DEEPEST = 20;

/** How many pages are read first. It is twice as many each time after that, as many people want only the first rows. */
const FIRST = 8;

/** A page to go to, with the cell of the page above that stands behind everything on it and below it. */
type Step = { readonly number: number; readonly behind?: Cells };

/** All cells of a tree in their order. */
export async function* cellsOf({ read, count, portion }: Database, root: number): AsyncGenerator<Cells> {
    let seen = 0;
    let most = Math.min(FIRST, portion);

    async function* follow(steps: readonly Step[], depth: number): AsyncGenerator<Cells> {
        for (let from = 0; from < steps.length;) {
            const some = steps.slice(from, from + most);
            from += some.length;
            seen += some.length;
            most = Math.min(most * 2, portion);
            // A broken tree can lead back to where it came from.
            if (depth > DEEPEST || seen > count) throw broken();
            const pages = await read(some.map(({ number }) => number));
            for (const [index, { number, behind }] of some.entries()) {
                const { cells, steps: below } = contentOf(pages[index], number);
                if (cells) yield cells;
                else yield* follow(below, depth + 1);
                if (behind) yield behind;
            }
        }
    }
    yield* follow([{ number: root }], 1);
}

function contentOf(page: DataView, number: number): { cells?: Cells; steps: Step[] } {
    // On the first page, the head of the file comes before all else.
    const head = number === 1 ? 100 : 0;
    const kind = page.getUint8(head);
    const isLeaf = kind === LEAF_TABLE || kind === LEAF_INDEX;
    if (!isLeaf && kind !== INNER_TABLE && kind !== INNER_INDEX) throw broken();
    const places: number[] = [];
    const first = head + (isLeaf ? 8 : 12);
    const end = first + page.getUint16(head + 3) * 2;
    for (let at = first; at < end; at += 2) places.push(page.getUint16(at));
    if (isLeaf) return { cells: { page, places }, steps: [] };

    const steps = places.map((place): Step => {
        const below = { number: page.getUint32(place) };
        // What the inner pages of a table have besides that are only numbers of rows.
        return kind === INNER_TABLE ? below : { ...below, behind: { page, places: [place + 4] } };
    });
    return { steps: [...steps, { number: page.getUint32(head + 8) }] };
}
