// Which triangles lie next to each other. An edge of a triangle begins at one of its corners and goes to the next one,
// so it has the number of that corner.

import type { Numbers } from "../model/model.ts";
import { sortedBy } from "../model/sorted.ts";

/** The corner that comes after this one in its triangle. */
export const nextOf = (corner: number): number => (corner % 3 === 2 ? corner - 2 : corner + 1);

/**
 * For each edge the next one between the same two points, around in a ring. An edge that no other triangle has leads to
 * itself, and one that two triangles share to the other and back. A closed surface has only such ones.
 */
export function ringsOf(triangles: Numbers, points: number): Numbers {
    const count = triangles.length;
    const [lows, highs] = [new Uint32Array(count), new Uint32Array(count)];
    for (let edge = 0; edge < count; edge += 1) {
        const from = triangles[edge];
        const to = triangles[nextOf(edge)];
        lows[edge] = from < to ? from : to;
        highs[edge] = from < to ? to : from;
    }
    const order = sortedBy(lows, sortedBy(highs, undefined, points), points);
    const rings = new Uint32Array(count);
    for (let first = 0, end = 0; first < count; first = end) {
        const edge = order[first];
        for (end = first + 1; end < count; end += 1) {
            const other = order[end];
            if (lows[other] !== lows[edge] || highs[other] !== highs[edge]) break;
            rings[order[end - 1]] = other;
        }
        rings[order[end - 1]] = edge;
    }
    return rings;
}

/** Whether only one triangle has this edge. */
export const isOpen = (rings: Numbers, edge: number): boolean => rings[edge] === edge;

/** Whether two triangles share this edge, as it has to be. */
export const isShared = (rings: Numbers, edge: number): boolean => rings[edge] !== edge && rings[rings[edge]] === edge;

/** Whether more than two triangles share this edge. */
export const isCrowded = (rings: Numbers, edge: number): boolean => rings[rings[edge]] !== edge;
