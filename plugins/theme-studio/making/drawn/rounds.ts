// The lines along which a landscape is equally high, as a hiker's map has them. What is cut out of paper has them too.

import type { Field } from "./noise.ts";
import type { Point } from "./svg.ts";

/** How high the land is at places in rows, each a `step` from the next, beginning a little outside of the drawing. */
export interface Heights {
    across: number;
    down: number;
    step: number;
    high: Float64Array;
}

/** How many steps a grid goes beyond the drawing on each side. */
const BEYOND = 3;

/** Lower than any land. All outermost places are this low, so that each line comes back to its start. */
const DEEP = -99;

/** The heights of `land` for a drawing so `wide` and so `high`. */
export function heightsOf(land: Field, wide: number, high: number, step: number): Heights {
    const [across, down] = [wide, high].map((side) => Math.ceil(side / step) + 2 * BEYOND + 1);
    const all = new Float64Array(across * down).fill(DEEP);
    for (let row = 1; row < down - 1; row += 1) {
        for (let column = 1; column < across - 1; column += 1) {
            all[row * across + column] = land((column - BEYOND) * step, (row - BEYOND) * step);
        }
    }
    return { across, down, step, high: all };
}

/** How low and how high it gets, but for the outermost places. */
export function rangeOf({ high }: Heights): [least: number, most: number] {
    let [least, most] = [Infinity, -Infinity];
    for (const one of high) {
        if (one === DEEP) continue;
        least = Math.min(least, one);
        most = Math.max(most, one);
    }
    return [least, most];
}

/** Where the land is highest among the places that are `there`. */
export function highestOf({ across, step, high }: Heights, there: (x: number, y: number) => boolean): Point {
    let [best, place]: [number, Point] = [-Infinity, [0, 0]];
    high.forEach((one, at) => {
        const [x, y] = [((at % across) - BEYOND) * step, (Math.floor(at / across) - BEYOND) * step];
        if (one > best && there(x, y)) [best, place] = [one, [x, y]];
    });
    return place;
}

/** The sides of a square between four places. At most one line goes over each. */
const [TOP, RIGHT, FOOT, LEFT] = [0, 1, 2, 3];

/**
 * From which side to which one the line goes, by which corners are higher: 8 for the upper left, 4 for the upper right,
 * 2 for the lower right and 1 for the lower left. What is higher is at its right hand.
 */
const WAYS: readonly (readonly number[])[] = [
    [],
    [LEFT, FOOT],
    [FOOT, RIGHT],
    [LEFT, RIGHT],
    [RIGHT, TOP],
    [RIGHT, TOP, LEFT, FOOT],
    [FOOT, TOP],
    [LEFT, TOP],
    [TOP, LEFT],
    [TOP, FOOT],
    [TOP, LEFT, FOOT, RIGHT],
    [TOP, RIGHT],
    [RIGHT, LEFT],
    [RIGHT, FOOT],
    [FOOT, LEFT],
    [],
];

/** The same for two higher corners that face each other, where the middle is higher too. */
const JOINED: Readonly<Record<number, readonly number[]>> = {
    5: [LEFT, TOP, RIGHT, FOOT],
    10: [TOP, RIGHT, FOOT, LEFT],
};

/** The lines round all land that is higher than `level`. One within another goes round a hollow. */
export function roundsAt({ across, down, step, high }: Heights, level: number): Point[][] {
    const next = new Int32Array(across * down * 2).fill(-1);
    for (let row = 0; row < down - 1; row += 1) {
        for (let column = 0; column < across - 1; column += 1) {
            const at = row * across + column;
            const corners = [high[at], high[at + 1], high[at + across + 1], high[at + across]];
            let which = 0;
            for (const corner of corners) which = which * 2 + (corner > level ? 1 : 0);
            if (which === 0 || which === 15) continue;
            const isJoined =
                (which === 5 || which === 10) && corners[0] + corners[1] + corners[2] + corners[3] > level * 4;
            const ways = isJoined ? JOINED[which] : WAYS[which];
            // A side by its number: that over a place is even, and that at its left is odd.
            const sides = [at * 2, at * 2 + 3, (at + across) * 2, at * 2 + 1];
            for (let way = 0; way < ways.length; way += 2) next[sides[ways[way]]] = sides[ways[way + 1]];
        }
    }
    const placeOf = (side: number): Point => {
        const at = side >> 1;
        const other = side % 2 === 0 ? at + 1 : at + across;
        const far = (level - high[at]) / (high[other] - high[at]);
        const [column, row] = [(at % across) - BEYOND, Math.floor(at / across) - BEYOND];
        return side % 2 === 0 ? [(column + far) * step, row * step] : [column * step, (row + far) * step];
    };
    const all: Point[][] = [];
    for (let first = 0; first < next.length; first += 1) {
        if (next[first] < 0) continue;
        const round: Point[] = [];
        for (let side = first; next[side] >= 0;) {
            round.push(placeOf(side));
            const following = next[side];
            next[side] = -1;
            side = following;
        }
        // Where a line turns within a square it has a kink. The middles of what is between the middles have none.
        all.push(middlesOf(middlesOf(round)));
    }
    return all;
}

/** The middles between each of the `points` and the next, all the way round. */
const middlesOf = (points: readonly Point[]): Point[] =>
    points.map(([x, y], at) => {
        const next = points[(at + 1) % points.length];
        return [(x + next[0]) / 2, (y + next[1]) / 2];
    });
