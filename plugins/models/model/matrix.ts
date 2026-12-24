// Where a part of a model stands: turned, made larger or smaller, and moved.

/**
 * Twelve numbers: what x, y and z of a point add to its new place, and how far it is moved.
 *
 *     x' = x * m[0] + y * m[3] + z * m[6] + m[9]
 */
export type Matrix = readonly number[];

export const AS_IT_IS: Matrix = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];

/** What `first` and then `second` do. */
export function both(first: Matrix, second: Matrix): Matrix {
    return first.map((_, at) => {
        const [row, column] = [at - (at % 3), at % 3];
        const sum =
            first[row] * second[column] + first[row + 1] * second[3 + column] + first[row + 2] * second[6 + column];
        return row === 9 ? sum + second[9 + column] : sum;
    });
}

/** Whether it swaps left and right. Then the triangles go around the other way, and have to be turned. */
export const isMirrored = (m: Matrix): boolean =>
    m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]) < 0;

/** Where the point is then whose coordinates stand from `at` on. */
export function moved(points: ArrayLike<number>, at: number, m: Matrix): [x: number, y: number, z: number] {
    const [x, y, z] = [points[at], points[at + 1], points[at + 2]];
    return [
        x * m[0] + y * m[3] + z * m[6] + m[9],
        x * m[1] + y * m[4] + z * m[7] + m[10],
        x * m[2] + y * m[5] + z * m[8] + m[11],
    ];
}

/**
 * What turns the way that a surface faces, for one that the matrix `m` moves. Where a side is made longer, a slope on
 * it gets flatter, so that isn't `m` itself. How long the way is then doesn't matter.
 */
export function facing(m: Matrix): Matrix {
    const side = isMirrored(m) ? -1 : 1;
    return [
        side * (m[4] * m[8] - m[5] * m[7]),
        side * (m[5] * m[6] - m[3] * m[8]),
        side * (m[3] * m[7] - m[4] * m[6]),
        side * (m[2] * m[7] - m[1] * m[8]),
        side * (m[0] * m[8] - m[2] * m[6]),
        side * (m[1] * m[6] - m[0] * m[7]),
        side * (m[1] * m[5] - m[2] * m[4]),
        side * (m[2] * m[3] - m[0] * m[5]),
        side * (m[0] * m[4] - m[1] * m[3]),
        0,
        0,
        0,
    ];
}

/** The mean of several matrices, each with its weight. */
export function mixed(each: readonly (readonly [Matrix, weight: number])[]): Matrix {
    const all = each.reduce((sum, [, weight]) => sum + weight, 0) || 1;
    return AS_IT_IS.map((_, at) => each.reduce((sum, [matrix, weight]) => sum + matrix[at] * weight, 0) / all);
}
