// A drawing of a theme as a pad, to go on with it: one that is made of whole cells, whoever wrote it.

import { type Ink, type Pad, SIZES } from "./pad.ts";

/** A drawing of nothing but paths on a square, and how many cells there are to a side of it. */
const PATHS = /^<svg [^>]*?viewBox=(["'])0 0 (\d+) \2\1[^>]*>((?:<path [^>]*\/>)+)<\/svg>$/;

/** A path along the sides of cells. */
const ALONG = /^(?:[Mm]-?\d+ -?\d+|[hv]-?\d+|z)+$/;

/** What an ink looks like in a drawing. */
const INK = /^(?:#[\da-f]{6}|@[a-z\d-]+)$/i;

/** The pad that the drawing `svg` is, or `undefined` if there is more in it than cells. */
export function padIn(svg: string): Pad | undefined {
    const [, , size, paths] = PATHS.exec(svg) ?? [];
    if (!SIZES.includes(Number(size))) return undefined;
    const cells = Array.from({ length: Number(size) ** 2 }, (): Ink | undefined => undefined);
    for (const [path] of paths.matchAll(/<path [^>]*\/>/g)) {
        const all = path.matchAll(/ ([\w-]+)=(["'])(.*?)\2/g);
        const {
            d = "",
            fill = "",
            ...more
        } = Object.fromEntries(Array.from(all, ([, name, , value]) => [name, value]));
        // This is what an empty pad has in it.
        if (Number(more["fill-opacity"]) === 0.01) continue;
        const isIn = INK.test(fill) && Object.keys(more).length === 0 ? cellsIn(d, Number(size)) : undefined;
        if (!isIn) return undefined;
        for (const at of cells.keys()) if (isIn[at]) cells[at] = fill;
    }
    return { size: Number(size), cells };
}

/** Which of the cells the path `d` goes round, or `undefined` if it isn't one along their sides. */
function cellsIn(d: string, size: number): boolean[] | undefined {
    if (!ALONG.test(d)) return undefined;
    const rounds = Array.from({ length: size * size }, () => 0);
    let [x, y, startX, startY] = [0, 0, 0, 0];
    // A side that goes down leads round all that is to the right of it, and one that goes up leads back.
    const goesTo = (toY: number) => {
        for (let row = Math.max(0, Math.min(y, toY)); row < Math.min(size, Math.max(y, toY)); row += 1) {
            for (let column = Math.max(0, x); column < size; column += 1)
                rounds[row * size + column] += Math.sign(toY - y);
        }
        y = toY;
    };
    for (const [, step, first, second] of d.matchAll(/([Mmhvz])(-?\d+)?(?: (-?\d+))?/g)) {
        const [far, down] = [Number(first), Number(second)];
        if (step === "h") x += far;
        else if (step === "v") goesTo(y + far);
        else if (step === "z") {
            if (x !== startX && y !== startY) return undefined;
            goesTo(startY);
            x = startX;
        } else {
            [x, y] = step === "M" ? [far, down] : [x + far, y + down];
            [startX, startY] = [x, y];
        }
    }
    return rounds.map((many) => many !== 0);
}
