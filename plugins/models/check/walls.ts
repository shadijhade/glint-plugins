// Takes out pieces of a surface that are too much: walls inside of a model, and flaps that hang on it.

import type { Numbers } from "../model/model.ts";
import { sortedBy } from "../model/sorted.ts";
import { surfacesOf } from "./area.ts";
import { isCrowded, isShared } from "./edges.ts";
import { without, type Mesh } from "./mesh.ts";
import { piecesOf, shellsOf, type Groups } from "./shells.ts";

/** A flap that is more than so much of what it hangs on may be there on purpose. */
const FLAP = 0.1;

/**
 * A piece is too much when it is no closed surface by itself, and an even number of others is left at each of its edges
 * without it. Where several are, as when a side is there twice, the smallest goes: a wall is smaller than the rest.
 */
export function withoutWalls(mesh: Mesh, rings: Numbers): Mesh {
    if (!rings.some((_, edge) => isCrowded(rings, edge))) return mesh;
    const pieces = piecesOf(mesh.triangles, rings, []);
    const shells = shellsOf(rings);
    const [surfaces, all] = [surfacesOf(mesh, pieces), surfacesOf(mesh, shells)];
    const shellAt = new Uint32Array(pieces.count);
    for (let number = 0; number < pieces.of.length; number += 1) shellAt[pieces.of[number]] = shells.of[number];
    const rims = rimsOf(rings, pieces);
    const isOut = new Uint8Array(pieces.count);
    const bySurface = Uint32Array.from({ length: pieces.count }, (_, piece) => piece);
    for (const piece of bySurface.sort((one, other) => surfaces[one] - surfaces[other])) {
        const { isTooMuch, isFlap } = standOf(rings, pieces, isOut, piece, rims(piece));
        if (isTooMuch && (!isFlap || surfaces[piece] < all[shellAt[piece]] * FLAP)) isOut[piece] = 1;
    }
    return without(
        mesh,
        Uint8Array.from(pieces.of, (piece) => isOut[piece]),
    );
}

/** Gives the edges of a piece that aren't shared by two triangles. */
function rimsOf(rings: Numbers, { of, count }: Groups): (piece: number) => Numbers {
    const edges = Uint32Array.from(rings.keys().filter((edge) => !isShared(rings, edge)));
    const owners = edges.map((edge) => of[Math.trunc(edge / 3)]);
    const sorted = sortedBy(owners, undefined, count).map((at) => edges[at]);
    const ends = new Uint32Array(count + 1);
    for (const owner of owners) ends[owner + 1] += 1;
    for (let piece = 0; piece < count; piece += 1) ends[piece + 1] += ends[piece];
    return (piece) => sorted.subarray(ends[piece], ends[piece + 1]);
}

/** How a piece stands to those that are still there, by the edges in its `rim`. */
function standOf(rings: Numbers, { of }: Groups, isOut: Uint8Array, piece: number, rim: Numbers) {
    let [isClosed, isFlap, hangs, isEven] = [true, false, false, true];
    for (const edge of rim) {
        let [own, others] = [1, 0];
        for (let other = rings[edge]; other !== edge; other = rings[other]) {
            const owner = of[Math.trunc(other / 3)];
            if (owner === piece) own += 1;
            else if (isOut[owner] === 0) others += 1;
        }
        if (own % 2 === 1) isClosed = false;
        if (others % 2 === 1) isEven = false;
        if (others === 0 && own % 2 === 1) isFlap = true;
        if (others > 0) hangs = true;
    }
    return { isTooMuch: !isClosed && isEven && hangs, isFlap };
}
