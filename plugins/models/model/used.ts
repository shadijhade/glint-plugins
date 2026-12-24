// Takes out the points that nothing lies between, as files can have more of them than they use.

import type { Floats, Model, Numbers } from "./model.ts";

/** The `points` that `triangles` have, and the triangles by the numbers that those have then. */
export function used({ points, triangles }: Pick<Model, "points" | "triangles">): {
    points: Floats;
    triangles: Numbers;
} {
    // First 1 for each point with a triangle, then its new number.
    const numbers = new Uint32Array(points.length / 3);
    for (let corner = 0; corner < triangles.length; corner += 1) numbers[triangles[corner]] = 1;
    const count = numbers.reduce((sum, isUsed) => sum + isUsed, 0);
    if (count === numbers.length) return { points, triangles };
    const left = new Float32Array(count * 3);
    for (let point = 0, to = 0; point < numbers.length; point += 1) {
        if (numbers[point] === 0) continue;
        for (let axis = 0; axis < 3; axis += 1) left[to * 3 + axis] = points[point * 3 + axis];
        numbers[point] = to;
        to += 1;
    }
    return { points: left, triangles: triangles.map((point) => numbers[point]) };
}
