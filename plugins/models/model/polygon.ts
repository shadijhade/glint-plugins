// Cuts polygons into triangles, those too that aren't convex.

import type { Floats } from "./model.ts";

const TRIANGLE = [0, 1, 2] as const;
const FAN = [0, 1, 2, 0, 2, 3] as const;
const OTHER_FAN = [1, 2, 3, 1, 3, 0] as const;

/**
 * The triangles of the polygon between the points in `ring`: three of its corners each, by where they stand in there.
 * All points have to be in `places`.
 */
export function cutPolygon(ring: readonly number[], places: Floats): readonly number[] {
    if (ring.length === 3) return TRIANGLE;
    const flat = flatten(ring, places);
    if (ring.length === 4) return isLeft(flat, 0, 1, 2) && isLeft(flat, 0, 2, 3) ? FAN : OTHER_FAN;
    return cutEars(flat);
}

/** The corners of a polygon as one sees them from the front: x and y of each. */
function flatten(ring: readonly number[], places: Floats): number[] {
    let [normalX, normalY, normalZ] = [0, 0, 0];
    let before = ring[ring.length - 1] * 3;
    for (const point of ring) {
        const at = point * 3;
        normalX += (places[before + 1] - places[at + 1]) * (places[before + 2] + places[at + 2]);
        normalY += (places[before + 2] - places[at + 2]) * (places[before] + places[at]);
        normalZ += (places[before] - places[at]) * (places[before + 1] + places[at + 1]);
        before = at;
    }
    const [sizeX, sizeY, sizeZ] = [Math.abs(normalX), Math.abs(normalY), Math.abs(normalZ)];
    const [across, up, isFront] =
        sizeZ >= sizeX && sizeZ >= sizeY
            ? [0, 1, normalZ > 0]
            : sizeX >= sizeY
              ? [1, 2, normalX > 0]
              : [2, 0, normalY > 0];
    return ring.flatMap((point) => {
        const [x, y] = [places[point * 3 + across], places[point * 3 + up]];
        return isFront ? [x, y] : [-x, y];
    });
}

/** Twice how large the triangle between three corners is. It is less than 0 when they go around to the right. */
function turn(flat: readonly number[], a: number, b: number, c: number): number {
    const [x, y] = [flat[a * 2], flat[a * 2 + 1]];
    return (flat[b * 2] - x) * (flat[c * 2 + 1] - y) - (flat[c * 2] - x) * (flat[b * 2 + 1] - y);
}

const isLeft = (flat: readonly number[], a: number, b: number, c: number): boolean => turn(flat, a, b, c) >= 0;

/** Takes one corner after another whose triangle has no other corner in it, until there are only three. */
function cutEars(flat: readonly number[]): number[] {
    const left = Array.from({ length: flat.length / 2 }, (_, corner) => corner);
    const triangles: number[] = [];
    // Once around without a corner to take, the polygon crosses itself. Then any will do.
    for (let at = 0, since = 0; left.length > 3;) {
        const [a, b, c] = [left[(at + left.length - 1) % left.length], left[at], left[(at + 1) % left.length]];
        if (since < left.length && !isEar(flat, left, a, b, c)) {
            at = (at + 1) % left.length;
            since += 1;
            continue;
        }
        triangles.push(a, b, c);
        left.splice(at, 1);
        // The corner before can be one now, and to go on from there keeps the triangles from getting thin.
        at %= left.length;
        since = 0;
    }
    return [...triangles, ...left];
}

function isEar(flat: readonly number[], left: readonly number[], a: number, b: number, c: number): boolean {
    if (turn(flat, a, b, c) <= 0) return false;
    return !left.some((corner) => {
        if (corner === a || corner === b || corner === c || isSame(flat, corner, a, b, c)) return false;
        return isLeft(flat, a, b, corner) && isLeft(flat, b, c, corner) && isLeft(flat, c, a, corner);
    });
}

/** Whether a corner is where one of the others is, as where a hole is joined to the outline. */
const isSame = (flat: readonly number[], corner: number, ...others: readonly number[]): boolean =>
    others.some((other) => flat[corner * 2] === flat[other * 2] && flat[corner * 2 + 1] === flat[other * 2 + 1]);
