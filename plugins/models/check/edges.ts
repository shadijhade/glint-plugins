// Which triangles lie next to each other. An edge of a triangle begins at one of its corners and goes to the next one,
// so it has the number of that corner.

import type { Numbers } from "../model/model.ts";
import { cornersAround } from "../model/normals.ts";
import { sortedBy } from "../model/sorted.ts";
import type { Mesh } from "./mesh.ts";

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

/** The edges of a mesh by their two points, for one who puts new ones into it. */
export class Edges {
    readonly #triangles: Numbers;
    readonly #around: ReturnType<typeof cornersAround>;
    /** The new ones, each as one number that its two points give. */
    readonly #added = new Set<number>();

    constructor({ points, triangles }: Mesh) {
        this.#triangles = triangles;
        this.#around = cornersAround(points.length / 3, triangles);
    }

    /** The edges that the mesh has between two points, whichever way they go. */
    between(one: number, other: number): number[] {
        const { starts, corners } = this.#around;
        // The middle of a disc has thousands of triangles around it, and a point at its rim only a few.
        const isFew = starts[one + 1] - starts[one] <= starts[other + 1] - starts[other];
        const [near, far] = isFew ? [one, other] : [other, one];
        const edges: number[] = [];
        for (let at = starts[near]; at < starts[near + 1]; at += 1) {
            const before = nextOf(nextOf(corners[at]));
            if (this.#triangles[nextOf(corners[at])] === far) edges.push(corners[at]);
            else if (this.#triangles[before] === far) edges.push(before);
        }
        return edges;
    }

    /** Whether somebody has put a new edge between two points. */
    isNew(one: number, other: number): boolean {
        return this.#added.has(this.#numberOf(one, other));
    }

    /** Says that there is a new edge between two points. */
    add(one: number, other: number): void {
        this.#added.add(this.#numberOf(one, other));
    }

    #numberOf(one: number, other: number): number {
        return Math.min(one, other) * this.#around.starts.length + Math.max(one, other);
    }
}
