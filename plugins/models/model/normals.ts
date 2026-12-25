// Which way the surface of a model faces at each corner of its triangles: smooth where it is round, and sharp at edges.

import type { Floats, Model, Numbers, Vector } from "./model.ts";

/** Triangles that meet at a greater angle than this have an edge between them. */
const SMOOTH = Math.cos((40 * Math.PI) / 180);

/** Around a point with more triangles than this, as in the middle of a disc, not each is compared with each. */
const FEW = 48;

/** The normal with this x, y and z in 30 bits. It is never 0, so that this can say that there is none. */
export function packedNormal(x: number, y: number, z: number): number {
    const size = Math.sqrt(x * x + y * y + z * z);
    if (!(size > 0)) return 0;
    if (size === Infinity) {
        // The squares of large numbers have no room, though the numbers themselves have.
        const most = Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
        return packedNormal(x / most, y / most, z / most);
    }
    const scale = 511 / size;
    return (
        (Math.round(x * scale) + 512) | ((Math.round(y * scale) + 512) << 10) | ((Math.round(z * scale) + 512) << 20)
    );
}

/** The way that a packed `normal` has, 1 long. Where there is none, that is up. */
export function normalIn(normal: number): Vector {
    if (normal === 0) return [0, 0, 1];
    const [x, y, z] = [(normal & 1023) - 512, ((normal >> 10) & 1023) - 512, ((normal >> 20) & 1023) - 512];
    const size = Math.hypot(x, y, z);
    return [x / size, y / size, z / size];
}

/** The normals of a model: those of its file, and where it says none, those that its shape has. */
export function normalsFor(model: Model): Numbers {
    const own = model.corners.normals;
    if (own && (model.triangles.length === 0 || !own.includes(0))) return own;
    const normals = normalsOf(model);
    return own ? own.map((normal, corner) => normal || normals[corner]) : normals;
}

/** The normals of all corners of a model by its shape, packed. */
export function normalsOf({ points, triangles }: Pick<Model, "points" | "triangles">): Numbers {
    const faces = facesOf(points, triangles);
    const { starts, corners } = cornersAround(points.length / 3, triangles);
    const normals = new Uint32Array(triangles.length);
    for (let point = 0; point + 1 < starts.length; point += 1) {
        const [from, to] = [starts[point], starts[point + 1]];
        if (to - from <= FEW) smoothFew(faces, corners, from, to, normals);
        else smoothMany(faces, corners, from, to, normals);
    }
    return normals;
}

/** Which way each triangle faces: three numbers, which are twice as long as it is large. */
export function facesOf(points: Floats, triangles: Numbers): Floats {
    const faces = new Float32Array(triangles.length);
    for (let at = 0; at < triangles.length; at += 3) {
        const a = triangles[at] * 3;
        const b = triangles[at + 1] * 3;
        const c = triangles[at + 2] * 3;
        const x = points[a];
        const y = points[a + 1];
        const z = points[a + 2];
        const [bx, by, bz] = [points[b] - x, points[b + 1] - y, points[b + 2] - z];
        const [cx, cy, cz] = [points[c] - x, points[c + 1] - y, points[c + 2] - z];
        faces[at] = by * cz - bz * cy;
        faces[at + 1] = bz * cx - bx * cz;
        faces[at + 2] = bx * cy - by * cx;
    }
    return faces;
}

/** The corners of triangles around each point: for the point n from `starts[n]` to `starts[n + 1]` in `corners`. */
export function cornersAround(points: number, triangles: Numbers): { starts: Numbers; corners: Numbers } {
    const starts = new Uint32Array(points + 1);
    for (let corner = 0; corner < triangles.length; corner += 1) starts[triangles[corner]] += 1;
    let sum = 0;
    for (let point = 0; point <= points; point += 1) starts[point] = sum += starts[point];
    // Each was the end of its corners, and going backwards makes it the beginning.
    const corners = new Uint32Array(triangles.length);
    for (let corner = triangles.length - 1; corner >= 0; corner -= 1) {
        corners[(starts[triangles[corner]] -= 1)] = corner;
    }
    return { starts, corners };
}

/** Gives each corner from `from` to `to` the mean of all triangles there that lie nearly as its own. */
function smoothFew(faces: Floats, corners: Numbers, from: number, to: number, normals: Numbers): void {
    for (let one = from; one < to; one += 1) {
        const own = corners[one] - (corners[one] % 3);
        const x = faces[own];
        const y = faces[own + 1];
        const z = faces[own + 2];
        const size = Math.sqrt(x * x + y * y + z * z) * SMOOTH;
        let sumX = 0;
        let sumY = 0;
        let sumZ = 0;
        for (let other = from; other < to; other += 1) {
            const at = corners[other] - (corners[other] % 3);
            const otherX = faces[at];
            const otherY = faces[at + 1];
            const otherZ = faces[at + 2];
            const along = x * otherX + y * otherY + z * otherZ;
            if (along < size * Math.sqrt(otherX * otherX + otherY * otherY + otherZ * otherZ)) continue;
            sumX += otherX;
            sumY += otherY;
            sumZ += otherZ;
        }
        normals[corners[one]] = packedNormal(sumX, sumY, sumZ);
    }
}

/** The same for many triangles around one point: each joins the first group that lies nearly as it does. */
function smoothMany(faces: Floats, corners: Numbers, from: number, to: number, normals: Numbers): void {
    const groups: { x: number; y: number; z: number; size: number; members: number[] }[] = [];
    for (let at = from; at < to; at += 1) {
        const own = corners[at] - (corners[at] % 3);
        const [x, y, z] = [faces[own], faces[own + 1], faces[own + 2]];
        const size = Math.hypot(x, y, z);
        const group = groups.find((group) => x * group.x + y * group.y + z * group.z >= SMOOTH * size * group.size);
        if (group === undefined) {
            groups.push({ x, y, z, size, members: [corners[at]] });
            continue;
        }
        group.x += x;
        group.y += y;
        group.z += z;
        group.size = Math.hypot(group.x, group.y, group.z);
        group.members.push(corners[at]);
    }
    for (const { x, y, z, members } of groups) {
        const normal = packedNormal(x, y, z);
        for (const corner of members) normals[corner] = normal;
    }
}
