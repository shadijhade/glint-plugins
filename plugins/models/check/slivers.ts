// Triangles without area: their corners are three points, but those lie on one line.

import type { Numbers } from "../model/model.ts";
import { areaOf, lengthOf } from "./area.ts";
import { isShared, nextOf } from "./edges.ts";
import { without, type Mesh } from "./mesh.ts";
import { shellsOf } from "./shells.ts";

/** Below this height a triangle has no area: a millionth of how large the model is. Numbers in files say no more. */
export const thinnest = (size: number): number => size * 1e-6;

/** The numbers of the triangles that are lower than `least`. */
export function sliversIn(mesh: Mesh, least: number): number[] {
    const slivers: number[] = [];
    for (let number = 0; number < mesh.triangles.length / 3; number += 1) {
        if (heightOf(mesh, number * 3, number * 3 + 1, number * 3 + 2) < least) slivers.push(number);
    }
    return slivers;
}

/** How high the triangle between the points at three corners is, over its longest edge. */
function heightOf({ points, triangles }: Mesh, one: number, other: number, third: number): number {
    const [a, b, c] = [triangles[one], triangles[other], triangles[third]];
    const longest = Math.max(lengthOf(points, a, b), lengthOf(points, b, c), lengthOf(points, a, c));
    return longest === 0 ? 0 : (areaOf(points, a, b, c) * 2) / longest;
}

/** Takes out the loose parts that have nothing but slivers. There is no gap where they were. */
export function withoutLines(mesh: Mesh, rings: Numbers, least: number): Mesh {
    const slivers = sliversIn(mesh, least);
    if (slivers.length === 0) return mesh;
    const { of, count } = shellsOf(rings);
    const left = new Uint32Array(count);
    for (const shell of of) left[shell] += 1;
    for (const number of slivers) left[of[number]] -= 1;
    return without(
        mesh,
        Uint8Array.from(of, (shell) => (left[shell] === 0 ? 1 : 0)),
    );
}

/**
 * Takes slivers out without leaving a gap: the triangle at the longest edge of one is cut in two at the corner that
 * lies on that edge. It may take several rounds, as a sliver can be next to others.
 */
export function withoutSlivers(mesh: Mesh, rings: Numbers, least: number): Mesh {
    const slivers = sliversIn(mesh, least);
    if (slivers.length === 0) return mesh;
    const [triangles, sources] = [mesh.triangles.slice(), mesh.sources.slice()];
    const isDone = new Uint8Array(triangles.length / 3);
    for (const number of slivers) {
        const long = longestOf(mesh, number);
        const beside = rings[long];
        const other = Math.trunc(beside / 3);
        if (!isShared(rings, long) || triangles[long] === triangles[beside]) continue;
        if (isDone[number] + isDone[other] > 0) continue;
        // From a to b goes the long edge, with c on it. The triangle beside it has the corners b, a and d.
        const [a, b, c, d] = [nextOf(beside), beside, nextOf(nextOf(long)), nextOf(nextOf(beside))];
        if (heightOf(mesh, a, d, c) < least || heightOf(mesh, d, b, c) < least) continue;
        for (const [at, corner] of [a, d, c, d, b, c].entries()) {
            const to = (at < 3 ? number * 3 : other * 3 - 3) + at;
            triangles[to] = mesh.triangles[corner];
            sources[to] = mesh.sources[corner];
        }
        isDone[number] = isDone[other] = 1;
    }
    return isDone.includes(1) ? { points: mesh.points, triangles, sources } : mesh;
}

/** The longest edge of a triangle. */
function longestOf({ points, triangles }: Mesh, number: number): number {
    const long = (edge: number) => lengthOf(points, triangles[edge], triangles[nextOf(edge)]);
    const edges = [number * 3, number * 3 + 1, number * 3 + 2];
    return edges.reduce((longest, edge) => (long(edge) > long(longest) ? edge : longest));
}
