// A ground broken into pieces, as glass and stone are: each place belongs to the piece whose middle is the nearest.

import type { Dice } from "../chance.ts";
import { inRound } from "./noise.ts";
import type { Point } from "./svg.ts";

/** One piece: where its middle is, and its corners from there. */
export interface Cell {
    readonly x: number;
    readonly y: number;
    readonly corners: readonly Point[];
}

/** How a ground is broken. */
export interface Break {
    wide: number;
    high: number;
    /** How many pieces are side by side, and how many rows of them there are, which has to be even. */
    across: number;
    down: number;
    /** From 0 for pieces that are all the same to 1 for none like another. */
    loose: number;
    /** How much is taken away at each side of a piece, so that there is a gap between it and the next. */
    gap: number;
}

/** The columns and rows from a piece to all others that it can have a side in common with. */
const NEAR = [-2, -1, 0, 1, 2].flatMap((below) => {
    const row = [-2, -1, 0, 1, 2].map((aside) => [aside, below] as const);
    return row.filter(([aside]) => aside !== 0 || below !== 0);
});

/** The pieces of a ground. What is broken goes on beyond each edge at the other side, so it can be a tile. */
export function cellsOf(throws: Dice, { wide, high, across, down, loose, gap }: Break): Cell[] {
    const [stepX, stepY] = [wide / across, high / down];
    const middles = Array.from({ length: across * down }, (_, at): Point => {
        const row = Math.floor(at / across);
        const [aside, below] = [throws.between(-0.5, 0.5) * loose, throws.between(-0.5, 0.5) * loose];
        return [((at % across) + 0.25 + (row % 2) / 2 + aside) * stepX, (row + 0.5 + below) * stepY];
    });
    return middles.map(([x, y], at) => {
        const [column, row] = [at % across, Math.floor(at / across)];
        const far = 2 * Math.max(stepX, stepY);
        let corners: Point[] = [
            [-far, -far],
            [far, -far],
            [far, far],
            [-far, far],
        ];
        for (const [aside, below] of NEAR) {
            const [otherColumn, otherRow] = [column + aside, row + below];
            const other = middles[inRound(otherRow, down) * across + inRound(otherColumn, across)];
            const toX = other[0] + Math.floor(otherColumn / across) * wide - x;
            const toY = other[1] + Math.floor(otherRow / down) * high - y;
            const long = Math.hypot(toX, toY);
            corners = cut(corners, toX / long, toY / long, long / 2 - gap);
        }
        return { x, y, corners };
    });
}

/** What is left of `corners` on this side of a line that is so `far` in the direction `x`, `y`. */
export function cut(corners: readonly Point[], x: number, y: number, far: number): Point[] {
    const left: Point[] = [];
    corners.forEach((corner, at) => {
        const next = corners[(at + 1) % corners.length];
        const [here, there] = [corner[0] * x + corner[1] * y - far, next[0] * x + next[1] * y - far];
        if (here <= 0) left.push(corner);
        if (here < 0 !== there < 0) {
            const part = here / (here - there);
            left.push([corner[0] + (next[0] - corner[0]) * part, corner[1] + (next[1] - corner[1]) * part]);
        }
    });
    return left;
}
