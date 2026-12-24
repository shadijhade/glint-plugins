// How large a model is, in its own unit.

import type { Model, Vector } from "./model.ts";

/** The box around a model, along x, y and z from its origin. */
export interface Box {
    readonly low: Vector;
    readonly high: Vector;
}

/** A box that gets larger with each place that has to be in it. One that lies nowhere changes nothing. */
export class GrowingBox implements Box {
    readonly low: [number, number, number] = [Infinity, Infinity, Infinity];
    readonly high: [number, number, number] = [-Infinity, -Infinity, -Infinity];

    add(x: number, y: number, z: number): void {
        const { low, high } = this;
        if (!Number.isFinite(x + y + z)) return;
        if (x < low[0]) low[0] = x;
        if (y < low[1]) low[1] = y;
        if (z < low[2]) low[2] = z;
        if (x > high[0]) high[0] = x;
        if (y > high[1]) high[1] = y;
        if (z > high[2]) high[2] = z;
    }
}

/** Whether there is nothing in a box. */
export const isEmpty = ({ low, high }: Box): boolean => low[0] > high[0];

/** The box around the points of a model. */
export function boxOf({ points }: Pick<Model, "points">): Box {
    const box = new GrowingBox();
    for (let at = 0; at < points.length; at += 3) box.add(points[at], points[at + 1], points[at + 2]);
    return box;
}

/** How long the box is along x, y and z. */
export const sizeOf = ({ low, high }: Box): Vector => [high[0] - low[0], high[1] - low[1], high[2] - low[2]];

export const middleOf = ({ low, high }: Box): Vector => [
    (low[0] + high[0]) / 2,
    (low[1] + high[1]) / 2,
    (low[2] + high[2]) / 2,
];

/** How long the longest side of a model is. */
export const longestOf = (model: Pick<Model, "points">): number => Math.max(...sizeOf(boxOf(model)));

/** How far the point that is furthest from the `middle` is away from it. */
export function reachOf({ points }: Pick<Model, "points">, [x, y, z]: Vector): number {
    let most = 0;
    for (let at = 0; at < points.length; at += 3) {
        const [across, along, up] = [points[at] - x, points[at + 1] - y, points[at + 2] - z];
        most = Math.max(most, across * across + along * along + up * up);
    }
    return Math.sqrt(most);
}

/**
 * How large the surface is, and how much is in it. The second is right only for one that is closed. The triangles that
 * have a 1 in `isTurned` face the wrong way.
 */
export function contentOf(
    { points, triangles }: Pick<Model, "points" | "triangles">,
    [x, y, z]: Vector,
    isTurned: ArrayLike<number>,
): { surface: number; volume: number } {
    let surface = 0;
    let volume = 0;
    for (let at = 0; at < triangles.length; at += 3) {
        const [a, b, c] = [triangles[at] * 3, triangles[at + 1] * 3, triangles[at + 2] * 3];
        const [ax, ay, az] = [points[a] - x, points[a + 1] - y, points[a + 2] - z];
        const [bx, by, bz] = [points[b] - points[a], points[b + 1] - points[a + 1], points[b + 2] - points[a + 2]];
        const [cx, cy, cz] = [points[c] - points[a], points[c + 1] - points[a + 1], points[c + 2] - points[a + 2]];
        const [faceX, faceY, faceZ] = [by * cz - bz * cy, bz * cx - bx * cz, bx * cy - by * cx];
        surface += Math.sqrt(faceX * faceX + faceY * faceY + faceZ * faceZ);
        const more = ax * faceX + ay * faceY + az * faceZ;
        volume += isTurned[at / 3] === 1 ? -more : more;
    }
    return { surface: surface / 2, volume: volume / 6 };
}
