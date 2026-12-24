// Which triangles hang together by their edges.

import type { Numbers } from "../model/model.ts";
import { isOpen, isShared } from "./edges.ts";
import type { Hole } from "./holes.ts";

/** The triangles in groups that are numbered from 0 on. */
export interface Groups {
    /** The number of the group of each triangle. */
    readonly of: Numbers;
    readonly count: number;
}

/** Pieces of a surface, within which it is known which triangles face the same way. */
export interface Pieces extends Groups {
    /** 1 for each triangle that faces the other way than the first one of its piece. */
    readonly isTurned: Uint8Array;
}

/** The loose parts of a model: triangles that hang together by whatever edges. */
export const shellsOf = (rings: Numbers): Groups => grouped(rings, () => true);

/** The pieces of a model: triangles that hang together by edges that no third one has, or over a hole. */
export function piecesOf(triangles: Numbers, rings: Numbers, holes: Iterable<Hole>): Pieces {
    const isTurned = new Uint8Array(rings.length / 3);
    // For this, the edges around a hole are a ring too. One side of a slit has other points than the other.
    let linked = rings;
    const isAgainst = new Set<number>();
    for (const { edges, isAlong } of holes) {
        if (linked === rings) linked = rings.slice();
        for (const [at, edge] of edges.entries()) {
            linked[edge] = edges[(at + 1) % edges.length];
            if (!isAlong[at]) isAgainst.add(edge);
        }
    }
    const groups = grouped(linked, (edge, other) => {
        if (!isOpen(rings, edge) && !isShared(rings, edge)) return false;
        // Two that face the same way go along their edge in opposite directions, and around a hole in the same.
        const isSame = isOpen(rings, edge)
            ? isAgainst.has(edge) === isAgainst.has(other)
            : triangles[edge] !== triangles[other];
        const own = isTurned[Math.trunc(edge / 3)];
        isTurned[Math.trunc(other / 3)] = isSame ? own : 1 - own;
        return true;
    });
    return { ...groups, isTurned };
}

/** Goes from triangle to triangle, over each `edge` that `goesOver` lets through to the `other` one in its ring. */
function grouped(rings: Numbers, goesOver: (edge: number, other: number) => boolean): Groups {
    const triangles = rings.length / 3;
    // While this runs, 0 is a triangle that nobody has come to.
    const of = new Uint32Array(triangles);
    const waiting = new Uint32Array(triangles);
    let count = 0;
    for (let first = 0; first < triangles; first += 1) {
        if (of[first] !== 0) continue;
        count += 1;
        of[first] = count;
        waiting[0] = first;
        for (let left = 1; left > 0;) {
            left -= 1;
            const begin = waiting[left] * 3;
            for (let edge = begin; edge < begin + 3; edge += 1) {
                for (let other = rings[edge]; other !== edge; other = rings[other]) {
                    const next = Math.trunc(other / 3);
                    if (of[next] !== 0 || !goesOver(edge, other)) continue;
                    of[next] = count;
                    waiting[left] = next;
                    left += 1;
                }
            }
        }
    }
    for (let triangle = 0; triangle < triangles; triangle += 1) of[triangle] -= 1;
    return { of, count };
}
