// Triangles without area: their corners are three points, but those lie on one line.

import type { Numbers } from "../model/model.ts";
import { areaOf, lengthOf } from "./area.ts";
import { Edges, isCrowded, isShared, nextOf } from "./edges.ts";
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
 * lies on that edge. It may take several rounds, as a sliver can be next to others. Where four triangles would share
 * the edge along the cut, it stays: a slicer can do with a sliver, but has to guess at such an edge.
 */
export function withoutSlivers(mesh: Mesh, rings: Numbers, least: number): Mesh {
    const slivers = sliversIn(mesh, least);
    if (slivers.length === 0) return mesh;
    const [triangles, sources] = [mesh.triangles.slice(), mesh.sources.slice()];
    const isDone = new Uint8Array(triangles.length / 3);
    let edges: Edges | undefined;
    for (const number of slivers) {
        const long = longestOf(mesh, number);
        const beside = rings[long];
        const other = Math.trunc(beside / 3);
        if (!isShared(rings, long) || triangles[long] === triangles[beside]) continue;
        if (isDone[number] + isDone[other] > 0) continue;
        // From a to b goes the long edge, with c on it. The triangle beside it has the corners b, a and d.
        const [a, b, c, d] = [nextOf(beside), beside, nextOf(nextOf(long)), nextOf(nextOf(beside))];
        if (heightOf(mesh, a, d, c) < least || heightOf(mesh, d, b, c) < least) continue;
        edges ??= new Edges(mesh);
        const backs = backsAt(mesh, rings, edges, [a, b, c, d]);
        if (!backs || backs.some((back) => isDone[back] === 1)) continue;
        edges.add(mesh.triangles[c], mesh.triangles[d]);
        for (const [at, corner] of [a, d, c, d, b, c].entries()) {
            const to = (at < 3 ? number * 3 : other * 3 - 3) + at;
            triangles[to] = mesh.triangles[corner];
            sources[to] = mesh.sources[corner];
        }
        for (const done of [number, other, ...backs]) isDone[done] = 1;
    }
    return isDone.includes(1) ? { points: mesh.points, triangles, sources } : mesh;
}

/**
 * The triangles that lie on the backs of the two that a cut from c to d makes, or nothing if it can't be made. Such a
 * one goes together with the new one, so that no more triangles share the edge than before.
 */
function backsAt(
    { triangles }: Mesh,
    rings: Numbers,
    edges: Edges,
    [a, b, c, d]: readonly [number, number, number, number],
): number[] | undefined {
    const [from, to] = [triangles[c], triangles[d]];
    if (edges.isNew(from, to)) return undefined;
    const there = edges.between(from, to);
    if (there.length === 0) return [];
    const backs = there.filter((edge) => {
        return triangles[nextOf(nextOf(edge))] === triangles[triangles[edge] === from ? a : b];
    });
    if (backs.length === 0) return undefined;
    // Where nothing else is at their edges, it is a flat body, and one side of that would stay as an open sheet.
    const isHeld = there.length > backs.length || [a, d, c, nextOf(nextOf(c))].some((edge) => isCrowded(rings, edge));
    return isHeld && there.length % 2 === 0 ? backs.map((edge) => Math.trunc(edge / 3)) : undefined;
}

/** The longest edge of a triangle. */
function longestOf({ points, triangles }: Mesh, number: number): number {
    const long = (edge: number) => lengthOf(points, triangles[edge], triangles[nextOf(edge)]);
    const edges = [number * 3, number * 3 + 1, number * 3 + 2];
    return edges.reduce((longest, edge) => (long(edge) > long(longest) ? edge : longest));
}
