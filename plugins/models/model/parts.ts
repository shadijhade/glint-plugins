// Which part of a model a triangle belongs to.

import type { Model, Numbers } from "./model.ts";

/** The number of the part of each triangle. */
export function partOfEach({ parts, triangles }: Pick<Model, "parts" | "triangles">): Numbers {
    const partOf = new Uint32Array(triangles.length / 3);
    for (const [number, { from, to }] of parts.entries()) partOf.fill(number, from, to);
    return partOf;
}
