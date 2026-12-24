// The triangles of a model while they are checked and mended.

import type { Floats, Model, Numbers } from "../model/model.ts";

export interface Mesh {
    readonly points: Floats;
    /** Three points for each triangle, by their numbers. */
    readonly triangles: Numbers;
    /** For each corner the one of the model that it comes from. It has the color of that, and all else. */
    readonly sources: Numbers;
}

export const meshOf = ({ points, triangles }: Pick<Model, "points" | "triangles">): Mesh => ({
    points,
    triangles,
    sources: triangles.map((_, corner) => corner),
});

/** The triangles that have a 0 in `isOut`. */
export function without(mesh: Mesh, isOut: Uint8Array): Mesh {
    const left = isOut.reduce((sum, is) => sum - is, isOut.length);
    if (left === isOut.length) return mesh;
    const triangles = new Uint32Array(left * 3);
    const sources = new Uint32Array(left * 3);
    for (let number = 0, at = 0; number < isOut.length; number += 1) {
        if (isOut[number] === 1) continue;
        for (let corner = number * 3; corner < number * 3 + 3; corner += 1, at += 1) {
            triangles[at] = mesh.triangles[corner];
            sources[at] = mesh.sources[corner];
        }
    }
    return { points: mesh.points, triangles, sources };
}

/** How many have a 1. */
export const countOf = (isIt: Uint8Array): number => isIt.reduce((sum, is) => sum + is, 0);
