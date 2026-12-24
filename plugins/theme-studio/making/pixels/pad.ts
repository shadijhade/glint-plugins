// A pad of cells that a small sign is drawn on, and what can be done with all of it at once. Nothing here changes the
// pad that it is given: each gives a new one.

/** What a cell is painted in: a color as "#rrggbb", or one of the window's by what it is for, as "@accent". */
export type Ink = string;

/** How many cells there can be to a side of a pad. */
export const SIZES: readonly number[] = [8, 12, 16, 24, 32];

/** A square of cells, row by row from the top. */
export interface Pad {
    /** How many cells there are to a side, which is one of {@link SIZES}. */
    size: number;
    /** What each is painted in. One with nothing on it is `undefined`. */
    cells: readonly (Ink | undefined)[];
}

/** The pad on which each cell has what `ink` says for its place, counted from the upper left corner. */
export function padOf(size: number, ink: (x: number, y: number) => Ink | undefined): Pad {
    return { size, cells: Array.from({ length: size * size }, (_, at) => ink(at % size, Math.floor(at / size))) };
}

/** What is on `pad` at this place. There is nothing beyond its edges. */
export function inkAt({ size, cells }: Pad, x: number, y: number): Ink | undefined {
    return x < 0 || y < 0 || x >= size || y >= size ? undefined : cells[y * size + x];
}

/** The cells that have a side in common with the one at this place. */
export const besides = (x: number, y: number): [x: number, y: number][] => [
    [x, y - 1],
    [x + 1, y],
    [x, y + 1],
    [x - 1, y],
];

/** Whether the same is drawn on both. */
export const isAlike = (one: Pad, other: Pad): boolean =>
    one.size === other.size && one.cells.every((ink, at) => ink === other.cells[at]);

/** A pad with nothing on it. */
export const emptyPad = (size: number): Pad => padOf(size, () => undefined);

/** All of it so many cells further. What goes over an edge comes back in at the other one, so nothing is lost. */
export function moved(pad: Pad, right: number, down: number): Pad {
    const from = (to: number, by: number) => (((to - by) % pad.size) + pad.size) % pad.size;
    return padOf(pad.size, (x, y) => inkAt(pad, from(x, right), from(y, down)));
}

/** All of it turned to the right by a quarter. */
export const turned = (pad: Pad): Pad => padOf(pad.size, (x, y) => inkAt(pad, y, pad.size - 1 - x));

/** All of it the other way round, so that what was on the left is on the right. */
export const flipped = (pad: Pad): Pad => padOf(pad.size, (x, y) => inkAt(pad, pad.size - 1 - x, y));

/** `pad` with an outline in `ink` round what is drawn, on the cells beside it that are free. */
export function outlined(pad: Pad, ink: Ink): Pad {
    const touches = (x: number, y: number) => besides(x, y).some(([x, y]) => inkAt(pad, x, y));
    return padOf(pad.size, (x, y) => inkAt(pad, x, y) ?? (touches(x, y) ? ink : undefined));
}

/** The inks on `pad`, each once: first the one for which `worth` gives the most, added up over all of its cells. */
function ranked(pad: Pad, worth: (x: number, y: number) => number): Ink[] {
    const sums = new Map<Ink, number>();
    pad.cells.forEach((_, at) => {
        const [x, y] = [at % pad.size, Math.floor(at / pad.size)];
        const ink = inkAt(pad, x, y);
        if (ink) sums.set(ink, (sums.get(ink) ?? 0) + worth(x, y));
    });
    return [...sums].sort(([, one], [, other]) => other - one).map(([ink]) => ink);
}

/** The inks on `pad`, each once, those with the most cells first. */
export const inksOf = (pad: Pad): Ink[] => ranked(pad, () => 1);

/** The ink that most of the edge of the drawing is in, as an outline is. An empty pad has none. */
export function outlineOf(pad: Pad): Ink | undefined {
    return ranked(pad, (x, y) => besides(x, y).filter(([x, y]) => !inkAt(pad, x, y)).length)[0];
}

/** The old cells that lie under a new one, across or down, and how much of it each of them covers. */
function covered(at: number, from: number, to: number): [cell: number, part: number][] {
    const [start, end] = [at * from, (at + 1) * from];
    const first = Math.floor(start / to);
    return Array.from({ length: Math.ceil(end / to) - first }, (_, more) => {
        const cell = first + more;
        return [cell, Math.min(end, (cell + 1) * to) - Math.max(start, cell * to)];
    });
}

/** The same drawing on a pad with `size` cells to a side. Two, three or four times as many change nothing in it. */
export function resized(pad: Pad, size: number): Pad {
    // Where two inks have as much of a cell, the outline wins, then what there is less of, such as the eyes.
    const inks = [outlineOf(pad), ...inksOf(pad).reverse(), undefined];
    const across = Array.from({ length: size }, (_, at) => covered(at, pad.size, size));
    return padOf(size, (x, y) => {
        const parts = new Map<Ink | undefined, number>();
        for (const [oldX, wide] of across[x]) {
            for (const [oldY, high] of across[y]) {
                const ink = inkAt(pad, oldX, oldY);
                parts.set(ink, (parts.get(ink) ?? 0) + wide * high);
            }
        }
        const most = Math.max(...parts.values());
        return inks.find((ink) => parts.get(ink) === most);
    });
}
