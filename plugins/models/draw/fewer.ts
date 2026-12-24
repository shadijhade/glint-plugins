// Fewer and larger triangles that stand for all of a model, so that it follows the hand while it is turned.

import type { Model } from "../model/model.ts";
import { Points } from "../model/points.ts";
import type { Shape } from "./scene.ts";

/**
 * The shape of a model when all points are joined that lie in the same cell of a grid, in the middle of them. The grid
 * has `cells` along the longest side, which is `size` long.
 */
export function fewer({ points, triangles }: Pick<Model, "points" | "triangles">, size: number, cells: number): Shape {
    const grid = new Points();
    const cellOf = new Uint32Array(points.length / 3);
    const scale = cells / size;
    for (let point = 0; point < cellOf.length; point += 1) {
        const at = point * 3;
        const [x, y, z] = [points[at] * scale, points[at + 1] * scale, points[at + 2] * scale];
        cellOf[point] = grid.add(Math.round(x), Math.round(y), Math.round(z));
    }
    const kept = new Uint32Array(triangles.length);
    const numbers = new Uint32Array(triangles.length / 3);
    let count = 0;
    for (let number = 0; number < numbers.length; number += 1) {
        const a = cellOf[triangles[number * 3]];
        const b = cellOf[triangles[number * 3 + 1]];
        const c = cellOf[triangles[number * 3 + 2]];
        if (a === b || b === c || a === c) continue;
        kept[count * 3] = a;
        kept[count * 3 + 1] = b;
        kept[count * 3 + 2] = c;
        numbers[count] = number;
        count += 1;
    }
    return {
        points: middles(points, cellOf, grid.count),
        triangles: kept.slice(0, count * 3),
        numbers: numbers.slice(0, count),
    };
}

/** The middle of the points of each cell. */
function middles(points: Model["points"], cellOf: Uint32Array, count: number): Model["points"] {
    const middle = new Float32Array(count * 3);
    const members = new Uint32Array(count);
    for (let point = 0; point < cellOf.length; point += 1) {
        const cell = cellOf[point];
        const share = 1 / (members[cell] += 1);
        for (let part = 0; part < 3; part += 1) {
            middle[cell * 3 + part] += (points[point * 3 + part] - middle[cell * 3 + part]) * share;
        }
    }
    return middle;
}
