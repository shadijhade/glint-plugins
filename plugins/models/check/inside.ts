// Which bodies of a model are around a hollow: they lie in another one, and face the other way than that.

import { boxOf, sizeOf } from "../model/measure.ts";
import type { Numbers } from "../model/model.ts";
import { EVERY, type Pause } from "../pause.ts";
import { Grid } from "./grid.ts";
import type { Mesh } from "./mesh.ts";
import type { Pieces } from "./shells.ts";

/** A place in a triangle: so much of each corner. By chance, no edge of another one is right above it. */
const SHARES = [0.2319, 0.3467, 0.4214] as const;

/** How many ends a body has: the last place in its triangles and the first one along each axis. */
const ENDS = 6;

/** How deep in it these are taken, as a part of the model's longest side: a hollow can go up to the outside. */
const DEPTH = 1e-5;

/** The pieces of a model that enclose something. */
export interface Bodies {
    /** Their numbers among all pieces. */
    readonly numbers: readonly number[];
    /** The first triangle of each piece. */
    readonly firsts: Numbers;
    /** 1 for each piece most of whose triangles face the other way than its first one. */
    readonly isTurned: Uint8Array;
    /** 1 for each piece most of whose triangles face into what it encloses. */
    readonly isInwards: Uint8Array;
}

/**
 * The bodies that are around a hollow. Such a one faces inwards and has another one around all of its ends. In one that
 * is inside out with all that is in it, it faces outwards.
 */
export async function hollowsIn(mesh: Mesh, pieces: Pieces, bodies: Bodies, pause: Pause): Promise<number[]> {
    const { numbers, isInwards } = bodies;
    if (!isInwards.includes(1)) return [];
    const { above, below } = await bodiesAround(mesh, pieces, bodies, pause);
    return numbers.filter((piece, number) => {
        const way = isInwards[piece] === 1 ? 1 : -1;
        const ends = Array.from({ length: ENDS }, (_, end) => number * ENDS + end);
        // Where one of the two ways out goes through a hole, nobody knows.
        const sure = ends.filter((end) => above[end] === below[end]);
        return sure.length > 0 ? sure.every((end) => above[end] * way > 0) : way > 0;
    });
}

/**
 * How many other bodies are around each end of the `bodies`: so many one leaves on the way up from there, out of the
 * model, and on the way down. One that is inside out counts as -1.
 */
async function bodiesAround(mesh: Mesh, { of, isTurned }: Pieces, bodies: Bodies, pause: Pause) {
    const { points, triangles } = mesh;
    const sides = sizeOf(boxOf(mesh));
    // The shortest way out meets the fewest triangles.
    const up = sides.indexOf(Math.min(...sides));
    const [across, down] = [(up + 1) % 3, (up + 2) % 3];
    const ends = endsOf(mesh, of, bodies);
    const [x, y, z] = [across, down, up].map((axis) => placesOf(mesh, ends, axis, Math.max(...sides) * DEPTH));
    const grid = new Grid(x, y);
    const [above, below] = [new Int32Array(ends.length), new Int32Array(ends.length)];
    for (let number = 0; number < of.length; number += 1) {
        if (number % EVERY === 0) await pause(number, of.length);
        const [a, b, c] = [triangles[number * 3] * 3, triangles[number * 3 + 1] * 3, triangles[number * 3 + 2] * 3];
        const [ax, bx, cx] = [points[a + across], points[b + across], points[c + across]];
        const [ay, by, cy] = [points[a + down], points[b + down], points[c + down]];
        const isAgainst = isTurned[number] !== bodies.isTurned[of[number]];
        const [left, right] = [Math.min(ax, bx, cx), Math.max(ax, bx, cx)];
        const [top, bottom] = [Math.min(ay, by, cy), Math.max(ay, by, cy)];
        grid.forEachIn(left, right, top, bottom, (end) => {
            if (bodies.numbers[Math.trunc(end / ENDS)] === of[number]) return;
            const [fromAx, fromBx, fromCx] = [ax - x[end], bx - x[end], cx - x[end]];
            const [fromAy, fromBy, fromCy] = [ay - y[end], by - y[end], cy - y[end]];
            // How much of the triangle is across from each corner, seen from above. In it, all have the same sign.
            const ofA = fromBx * fromCy - fromCx * fromBy;
            const ofB = fromCx * fromAy - fromAx * fromCy;
            const ofC = fromAx * fromBy - fromBx * fromAy;
            if (!((ofA > 0 && ofB > 0 && ofC > 0) || (ofA < 0 && ofB < 0 && ofC < 0))) return;
            const height = (ofA * points[a + up] + ofB * points[b + up] + ofC * points[c + up]) / (ofA + ofB + ofC);
            // The way up leaves a body through a triangle that faces up, and comes into it through one that faces down.
            const facing = ofA > 0 === isAgainst ? -1 : 1;
            if (height > z[end]) above[end] += facing;
            else below[end] -= facing;
        });
    }
    return { above, below };
}

/** For each of the `bodies` the triangles that it ends with: the last one and the first one along each axis. */
function endsOf(mesh: Mesh, of: Numbers, { numbers, firsts }: Bodies): Numbers {
    const ends = Uint32Array.from(
        { length: numbers.length * ENDS },
        (_, end) => firsts[numbers[Math.trunc(end / ENDS)]],
    );
    /** Where the ends of each piece begin, and 1. */
    const begins = new Uint32Array(firsts.length);
    for (const [number, piece] of numbers.entries()) begins[piece] = number * ENDS + 1;
    for (let number = 0; number < of.length; number += 1) {
        const begin = begins[of[number]] - 1;
        if (begin < 0) continue;
        for (let axis = 0; axis < 3; axis += 1) {
            const [last, first] = [begin + axis * 2, begin + axis * 2 + 1];
            const place = placeIn(mesh, number, axis);
            if (place > placeIn(mesh, ends[last], axis)) ends[last] = number;
            if (place < placeIn(mesh, ends[first], axis)) ends[first] = number;
        }
    }
    return ends;
}

/** Where the `ends` are along an `axis`. Those that are the last or the first along it are taken so much deeper. */
function placesOf(mesh: Mesh, ends: Numbers, axis: number, depth: number): Float64Array {
    const places = new Float64Array(ends.length);
    for (let end = 0; end < ends.length; end += 1) places[end] = placeIn(mesh, ends[end], axis);
    for (let last = axis * 2; last < ends.length; last += ENDS) {
        places[last] -= depth;
        places[last + 1] += depth;
    }
    return places;
}

/** Where the place in a triangle is along an `axis`. */
function placeIn({ points, triangles }: Mesh, number: number, axis: number): number {
    const [a, b, c] = [triangles[number * 3], triangles[number * 3 + 1], triangles[number * 3 + 2]];
    return SHARES[0] * points[a * 3 + axis] + SHARES[1] * points[b * 3 + axis] + SHARES[2] * points[c * 3 + axis];
}
