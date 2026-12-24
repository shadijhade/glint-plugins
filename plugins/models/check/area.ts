// How large triangles and holes are.

import type { Floats } from "../model/model.ts";
import type { Mesh } from "./mesh.ts";
import type { Groups } from "./shells.ts";

/** How large the triangle between three points is. */
export function areaOf(points: Floats, a: number, b: number, c: number): number {
    const [x, y, z] = [points[a * 3], points[a * 3 + 1], points[a * 3 + 2]];
    const [bx, by, bz] = [points[b * 3] - x, points[b * 3 + 1] - y, points[b * 3 + 2] - z];
    const [cx, cy, cz] = [points[c * 3] - x, points[c * 3 + 1] - y, points[c * 3 + 2] - z];
    const [nx, ny, nz] = [by * cz - bz * cy, bz * cx - bx * cz, bx * cy - by * cx];
    return Math.sqrt(nx * nx + ny * ny + nz * nz) / 2;
}

/** How far two points are from each other. */
export const lengthOf = (points: Floats, a: number, b: number): number => {
    const [x, y, z] = [
        points[b * 3] - points[a * 3],
        points[b * 3 + 1] - points[a * 3 + 1],
        points[b * 3 + 2] - points[a * 3 + 2],
    ];
    return Math.sqrt(x * x + y * y + z * z);
};

/** How large the surface of each group of triangles is. */
export function surfacesOf({ points, triangles }: Mesh, { of, count }: Groups): Float64Array {
    const surfaces = new Float64Array(count);
    for (let number = 0; number < of.length; number += 1) {
        const first = number * 3;
        surfaces[of[number]] += areaOf(points, triangles[first], triangles[first + 1], triangles[first + 2]);
    }
    return surfaces;
}

/** How large a hole is that has these points around it, seen from where it is largest. */
export function flatSize(points: Floats, ring: readonly number[]): number {
    const [x, y, z] = [points[ring[0] * 3], points[ring[0] * 3 + 1], points[ring[0] * 3 + 2]];
    let [sumX, sumY, sumZ] = [0, 0, 0];
    for (let at = 1; at + 1 < ring.length; at += 1) {
        const [b, c] = [ring[at] * 3, ring[at + 1] * 3];
        const [bx, by, bz] = [points[b] - x, points[b + 1] - y, points[b + 2] - z];
        const [cx, cy, cz] = [points[c] - x, points[c + 1] - y, points[c + 2] - z];
        sumX += by * cz - bz * cy;
        sumY += bz * cx - bx * cz;
        sumZ += bx * cy - by * cx;
    }
    return Math.sqrt(sumX * sumX + sumY * sumY + sumZ * sumZ) / 2;
}
