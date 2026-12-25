// Finds the triangles that fill a hole.

import type { Floats, Numbers } from "../model/model.ts";
import { cutPolygon } from "../model/polygon.ts";
import { areaOf } from "./area.ts";
import { Edges, nextOf } from "./edges.ts";
import type { Mesh } from "./mesh.ts";

/** Around a hole with more edges than this, not all ways to fill it are compared. */
const FEW = 64;

/** Says for a ring of points which of its corners are joined to triangles: three places in the ring for each. */
export type Fill = (ring: readonly number[]) => readonly number[];

/** Whether an edge between two points would be one too many. */
type IsTaken = (one: number, other: number) => boolean;

/** Fills holes in a mesh so that the new surface is as small as it can be: that is flat, or goes on around an edge. */
export function fillFor(mesh: Mesh): Fill {
    const edges = new Edges(mesh);
    const isThere: IsTaken = (one, other) => edges.between(one, other).length > 0;
    // Two holes can have the same two points, and only one of them can have the edge between those.
    const isTaken: IsTaken = (one, other) => edges.isNew(one, other) || isThere(one, other);
    const small = (ring: readonly number[]) =>
        leastArea(mesh.points, ring, isTaken) ?? leastArea(mesh.points, ring, isThere);
    return (ring) => {
        const corners = (ring.length <= FEW ? small(ring) : undefined) ?? cutPolygon(ring, mesh.points);
        for (let at = 0; at < corners.length; at += 1) edges.add(ring[corners[at]], ring[corners[nextOf(at)]]);
        return corners;
    };
}

/** Tries all ways to cut a small ring into triangles. What is best for a part of it, is part of the best for more. */
function leastArea(points: Floats, ring: readonly number[], isTaken: IsTaken): number[] | undefined {
    const count = ring.length;
    /** How small the part of the ring between two corners can be, and the corner of the triangle at its edge. */
    const least = new Float64Array(count * count);
    const thirds = new Uint32Array(count * count);
    for (let span = 2; span < count; span += 1) {
        for (let from = 0; from + span < count; from += 1) {
            const to = from + span;
            const part = from * count + to;
            least[part] = Infinity;
            if (span < count - 1 && isTaken(ring[from], ring[to])) continue;
            for (let third = from + 1; third < to; third += 1) {
                const rest = least[from * count + third] + least[third * count + to];
                const area = rest + areaOf(points, ring[from], ring[third], ring[to]);
                if (area >= least[part]) continue;
                least[part] = area;
                thirds[part] = third;
            }
        }
    }
    return least[count - 1] === Infinity ? undefined : trianglesIn(thirds, count, 0, count - 1);
}

function trianglesIn(thirds: Numbers, count: number, from: number, to: number): number[] {
    if (to - from < 2) return [];
    const third = thirds[from * count + to];
    return [from, third, to, ...trianglesIn(thirds, count, from, third), ...trianglesIn(thirds, count, third, to)];
}
