// Where the nodes of a glTF are in the end. Each stands within the one around it.

import { AS_IT_IS, both, type Matrix } from "../model/matrix.ts";
import { entryAt, type Gltf, type Node } from "./gltf-file.ts";

/** The nodes of the scene that is shown, by their numbers, with their places. */
export function placesIn({ nodes = [], scenes, scene = 0 }: Gltf): Map<number, Matrix> {
    const places = new Map<number, Matrix>();
    const place = (number: number, around: Matrix) => {
        // A node can't be in two others, or in itself.
        if (places.has(number)) return;
        const node = entryAt(nodes, number);
        const matrix = both(matrixOf(node), around);
        places.set(number, matrix);
        for (const child of node.children ?? []) place(child, matrix);
    };
    const inOthers = new Set(nodes.flatMap(({ children = [] }) => children));
    const roots = scenes?.[scene]?.nodes ?? [...nodes.keys()].filter((node) => !inOthers.has(node));
    for (const root of roots) place(root, AS_IT_IS);
    return places;
}

/** Where a node is within the one around it. */
const matrixOf = ({ matrix, translation, rotation, scale }: Node): Matrix =>
    matrix ? fromColumns(matrix) : matrixBy(translation, rotation, scale);

/** What makes something as much larger as `scale` says, then turns it by a quaternion, and then moves it. */
export function matrixBy(
    move: Iterable<number> = [0, 0, 0],
    rotation: Iterable<number> = [0, 0, 0, 1],
    scale: Iterable<number> = [1, 1, 1],
): Matrix {
    const [x, y, z, w] = rotation;
    const [a, b, c] = scale;
    return [
        (1 - 2 * (y * y + z * z)) * a,
        2 * (x * y + z * w) * a,
        2 * (x * z - y * w) * a,
        2 * (x * y - z * w) * b,
        (1 - 2 * (x * x + z * z)) * b,
        2 * (y * z + x * w) * b,
        2 * (x * z + y * w) * c,
        2 * (y * z - x * w) * c,
        (1 - 2 * (x * x + y * y)) * c,
        ...move,
    ];
}

/** The matrix that stands in a glTF as four columns of four numbers, of which the last is always 0 or 1. */
export const fromColumns = (columns: ArrayLike<number>): Matrix =>
    [0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14].map((at) => columns[at]);
