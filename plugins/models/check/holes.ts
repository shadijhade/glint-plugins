// The holes in a surface: the edges around them that only one triangle has, one after another.

import type { Numbers } from "../model/model.ts";
import { cornersAround } from "../model/normals.ts";
import { isOpen, nextOf } from "./edges.ts";
import type { Mesh } from "./mesh.ts";

export interface Hole {
    /** The points around it, in the order in which one comes to them. */
    readonly points: readonly number[];
    /** The edge that begins at each of these. */
    readonly edges: readonly number[];
    /** Which of them go this way around. On a surface that faces one way, all of them do, or none. */
    readonly isAlong: readonly boolean[];
}

/** The edges that only one triangle has. */
export function openEdgesOf(rings: Numbers): Numbers {
    let count = 0;
    for (let edge = 0; edge < rings.length; edge += 1) count += isOpen(rings, edge) ? 1 : 0;
    const open = new Uint32Array(count);
    for (let edge = 0, at = 0; at < count; edge += 1) {
        if (isOpen(rings, edge)) open[at++] = edge;
    }
    return open;
}

/**
 * Follows the `open` edges of a mesh, and gives each hole once one is around it. Leaves and grass have a million of
 * them, so whoever needs them twice asks for them twice, and nobody keeps them.
 */
export function* holesOf({ points, triangles }: Mesh, open: Numbers): Generator<Hole> {
    const ends = new Uint32Array(open.length * 2);
    for (let at = 0; at < open.length; at += 1) {
        ends[at * 2] = triangles[open[at]];
        ends[at * 2 + 1] = triangles[nextOf(open[at])];
    }
    const { starts, corners } = cornersAround(points.length / 3, ends);
    const isUsed = new Uint8Array(open.length);
    /** An edge at the point that nobody has gone along: one that begins there, or else one that ends there. */
    const onwardFrom = (point: number): number | undefined => {
        let other: number | undefined;
        for (let at = starts[point]; at < starts[point + 1]; at += 1) {
            const edge = corners[at] >> 1;
            if (isUsed[edge] === 1) continue;
            if (corners[at] % 2 === 0) return edge;
            other = edge;
        }
        return other;
    };
    for (let first = 0; first < open.length; first += 1) {
        if (isUsed[first] === 1) continue;
        // The way so far: its points, and where each stands in it. Where one comes to it again, a hole is closed.
        const way = { points: new Array<number>(), edges: new Array<number>(), isAlong: new Array<boolean>() };
        const placeOf = new Map<number, number>();
        let point = ends[first * 2];
        for (let edge: number | undefined = first; edge !== undefined; edge = onwardFrom(point)) {
            const isAlong = ends[edge * 2] === point;
            isUsed[edge] = 1;
            placeOf.set(point, way.points.length);
            way.points.push(point);
            way.edges.push(open[edge]);
            way.isAlong.push(isAlong);
            point = ends[edge * 2 + (isAlong ? 1 : 0)];
            const begin = placeOf.get(point);
            if (begin === undefined) continue;
            const around = way.points.splice(begin);
            for (const passed of around) placeOf.delete(passed);
            yield { points: around, edges: way.edges.splice(begin), isAlong: way.isAlong.splice(begin) };
        }
    }
}
