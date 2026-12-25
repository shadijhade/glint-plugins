// Closes cracks: gaps between triangles whose points are nearly the same, as when a program has rounded them.

import { join, leaderOf, leadersOf } from "../model/leaders.ts";
import type { Floats, Numbers } from "../model/model.ts";
import { Points } from "../model/points.ts";
import { sortedBy } from "../model/sorted.ts";
import type { Pause } from "../pause.ts";
import { nextOf } from "./edges.ts";
import { openEdgesOf } from "./holes.ts";
import type { Mesh } from "./mesh.ts";

/** Two near points are in the same cell of a grid, or of one that is moved by half a cell in some direction. */
const GRIDS = 8;

/** Joins the points of open edges that are nearer to each other than `reach`, but none of two parts. */
export async function withoutCracks(
    mesh: Mesh,
    rings: Numbers,
    partOf: Numbers,
    reach: number,
    pause: Pause,
): Promise<Mesh> {
    const { points, triangles, sources } = mesh;
    const open = openEdgesOf(rings);
    if (open.length === 0) return mesh;
    const leaders = leadersOf(points.length / 3);
    const parts = new Uint32Array(leaders.length);
    const isAtRim = new Uint8Array(leaders.length);
    for (const edge of open) {
        for (const corner of [edge, nextOf(edge)]) {
            isAtRim[triangles[corner]] = 1;
            parts[triangles[corner]] = partOf[Math.trunc(sources[corner] / 3)];
        }
    }
    const found = leaders.filter((point) => isAtRim[point] === 1);
    const partOfPoint = found.map((point) => parts[point]);
    const count = partOfPoint.reduce((most, part) => Math.max(most, part + 1), 0);
    const rim = sortedBy(partOfPoint, undefined, count).map((at) => found[at]);
    for (let moved = 0; moved < GRIDS; moved += 1) {
        await pause(moved, GRIDS);
        joinCells(points, rim, leaders, parts, reach, moved);
    }
    return { points, sources, triangles: triangles.map((point) => leaderOf(leaders, point)) };
}

/**
 * Joins the points in `rim` that share a cell, in a grid that is moved along x, y and z where `moved` has a bit. Those
 * of one part stand together there, and each part has cells of its own.
 */
function joinCells(points: Floats, rim: Numbers, leaders: Numbers, parts: Numbers, reach: number, moved: number): void {
    const grid = new Points();
    const firsts: number[] = [];
    const [moveX, moveY, moveZ] = [(moved & 1) / 2, ((moved >> 1) & 1) / 2, ((moved >> 2) & 1) / 2];
    const scale = 1 / (reach * 2);
    let part = -1;
    for (const point of rim) {
        if (parts[point] !== part) grid.beginPart();
        part = parts[point];
        const [x, y, z] = [points[point * 3], points[point * 3 + 1], points[point * 3 + 2]];
        const cell = grid.add(
            Math.floor(x * scale + moveX),
            Math.floor(y * scale + moveY),
            Math.floor(z * scale + moveZ),
        );
        const first = (firsts[cell] ??= point);
        const far = Math.hypot(points[first * 3] - x, points[first * 3 + 1] - y, points[first * 3 + 2] - z);
        if (far <= reach) join(leaders, first, point);
    }
}
