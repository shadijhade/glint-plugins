// Which triangles face the wrong way: into what the surface encloses, or against the triangles next to them.

import type { Numbers } from "../model/model.ts";
import type { Pause } from "../pause.ts";
import { flatSize, lengthOf } from "./area.ts";
import { isCrowded, nextOf } from "./edges.ts";
import { holesOf, openEdgesOf, type Hole } from "./holes.ts";
import { hollowsIn } from "./inside.ts";
import type { Mesh } from "./mesh.ts";
import { piecesOf, type Pieces } from "./shells.ts";

/** What is known of each piece, seen from its first point as if all of it faced as its first triangle does. */
interface Measured {
    /** Six times what it encloses. */
    readonly volume: Float64Array;
    /** How large the holes in it are together, or at most so large. */
    readonly open: Float64Array;
    /** How far it reaches from its first point. */
    readonly reach: Float64Array;
    /** The number of its first triangle, how many it has, and how many of them face the other way. */
    readonly firsts: Numbers;
    readonly triangles: Numbers;
    readonly turned: Numbers;
}

/** Marks the triangles that face the wrong way. */
export async function wrongSidesOf(mesh: Mesh, rings: Numbers, pause: Pause): Promise<Uint8Array> {
    const open = openEdgesOf(rings);
    const pieces = piecesOf(mesh.triangles, rings, holesOf(mesh, open));
    const measured = measure(mesh, rings, pieces, holesOf(mesh, open));
    const isWrong = await wrongPiecesOf(mesh, pieces, measured, pause);
    return pieces.isTurned.map((isTurned, number) => isTurned ^ isWrong[pieces.of[number]]);
}

/** Marks the pieces whose first triangle faces the wrong way. */
async function wrongPiecesOf(mesh: Mesh, pieces: Pieces, measured: Measured, pause: Pause): Promise<Uint8Array> {
    const { volume, open, reach, firsts, triangles, turned } = measured;
    const isTurned = Uint8Array.from(turned, (number, piece) => (number * 2 > triangles[piece] ? 1 : 0));
    const isWrong = isTurned.slice();
    const numbers: number[] = [];
    for (let piece = 0; piece < pieces.count; piece += 1) {
        // Where the volume could come from the holes alone, it says nothing, and most of the triangles are right.
        if (Math.abs(volume[piece]) / 6 <= (open[piece] * reach[piece]) / 3) continue;
        isWrong[piece] = volume[piece] < 0 ? 1 : 0;
        numbers.push(piece);
    }
    const isInwards = isWrong.map((isFirstWrong, piece) => isFirstWrong ^ isTurned[piece]);
    // Around a hollow in a model, the surface faces into that, and is right.
    for (const piece of await hollowsIn(mesh, pieces, { numbers, firsts, isTurned, isInwards }, pause)) {
        isWrong[piece] ^= 1;
    }
    return isWrong;
}

function measure({ points, triangles }: Mesh, rings: Numbers, pieces: Pieces, holes: Iterable<Hole>): Measured {
    const { of, count, isTurned } = pieces;
    const [volume, rim, reach] = [new Float64Array(count), new Float64Array(count), new Float64Array(count)];
    const [members, turned, firsts] = [new Uint32Array(count), new Uint32Array(count), new Uint32Array(count)];
    for (let number = 0; number < of.length; number += 1) {
        const piece = of[number];
        if (members[piece] === 0) firsts[piece] = number;
        members[piece] += 1;
        turned[piece] += isTurned[number];
        const first = triangles[firsts[piece] * 3] * 3;
        const [x, y, z] = [points[first], points[first + 1], points[first + 2]];
        const [a, b, c] = [triangles[number * 3] * 3, triangles[number * 3 + 1] * 3, triangles[number * 3 + 2] * 3];
        const [ax, ay, az] = [points[a] - x, points[a + 1] - y, points[a + 2] - z];
        const [bx, by, bz] = [points[b] - x, points[b + 1] - y, points[b + 2] - z];
        const [cx, cy, cz] = [points[c] - x, points[c + 1] - y, points[c + 2] - z];
        const six = ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
        volume[piece] += isTurned[number] ? -six : six;
        reach[piece] = Math.max(reach[piece], Math.sqrt(ax * ax + ay * ay + az * az));
        for (let edge = number * 3; edge < number * 3 + 3; edge += 1) {
            if (!isCrowded(rings, edge) || isPaired(triangles, rings, of, isTurned, edge)) continue;
            rim[piece] += lengthOf(points, triangles[edge], triangles[nextOf(edge)]);
        }
    }
    // What an edge leaves open is no larger than a circle that has it as its rim.
    const open = rim.map((length) => length ** 2 / (4 * Math.PI));
    for (const hole of holes) open[of[Math.trunc(hole.edges[0] / 3)]] += flatSize(points, hole.points);
    return { volume, open, reach, firsts, triangles: members, turned };
}

/** Whether a piece touches itself at an edge, and is closed there: as many of its triangles go along it each way. */
function isPaired(triangles: Numbers, rings: Numbers, of: Numbers, isTurned: Uint8Array, edge: number): boolean {
    const piece = of[Math.trunc(edge / 3)];
    let ways = 0;
    let other = edge;
    do {
        const number = Math.trunc(other / 3);
        if (of[number] === piece) ways += (triangles[other] === triangles[edge]) === (isTurned[number] === 0) ? 1 : -1;
        other = rings[other];
    } while (other !== edge);
    return ways === 0;
}
