// Writes PLY: points with their colors, and triangles between them.

import { columnsOf, joinRows } from "../model/joined.ts";
import type { Floats, Model, Numbers } from "../model/model.ts";
import { normalIn } from "../model/normals.ts";
import type { Pause } from "../pause.ts";
import { colorsOfCorners } from "./colors.ts";

/** How many points or triangles are written at once. */
const AT_ONCE = 1 << 16;

/** One thing that a point or a triangle has: how the head calls it, how many bytes it has, and how it is written. */
interface Property {
    readonly head: string;
    readonly size: number;
    readonly write: (view: DataView, at: number, number: number) => void;
}

/** The bytes of a PLY. `picture` is the name of a file beside it, for a model that has one picture everywhere. */
export async function* plyOf(model: Model, picture: string | undefined, pause: Pause): AsyncGenerator<Uint8Array> {
    const { points, triangles, corners } = model;
    const [pointCount, count] = [points.length / 3, triangles.length / 3];
    const colors = picture ? undefined : colorsOfCorners(model);
    const { numbers, firsts } =
        count === 0
            ? { numbers: triangles, firsts: Uint32Array.from({ length: pointCount }, (_, point) => point) }
            : joinRows([...columnsOf(triangles), ...columnsOf(colors)], triangles.length);
    const ofPoints = [placeOf(model), count === 0 && normalOf(corners.normals), colorOf(colors)].filter(isThere);
    const ofTriangles = [threeOf(numbers), picture && uvsOf(corners.uvs)].filter(isThere);
    const head = [
        "ply",
        "format binary_little_endian 1.0",
        "comment Written by Models for Glint",
        ...(picture ? [`comment TextureFile ${picture}`] : []),
        `element vertex ${firsts.length}`,
        ...ofPoints.map(({ head }) => head),
        ...(count > 0 ? [`element face ${count}`, ...ofTriangles.map(({ head }) => head)] : []),
        "end_header\n",
    ];
    yield new TextEncoder().encode(head.join("\n"));
    yield* rowsOf(
        ofPoints,
        firsts.length,
        (row) => firsts[row],
        (done) => pause(done, firsts.length + count),
    );
    yield* rowsOf(
        ofTriangles,
        count,
        (row) => row,
        (done) => pause(firsts.length + done, firsts.length + count),
    );
}

const isThere = (property: Property | false | "" | undefined): property is Property => typeof property === "object";

/** The bytes of `count` rows. `numberOf` says for each what is in it. */
async function* rowsOf(
    properties: readonly Property[],
    count: number,
    numberOf: (row: number) => number,
    pause: (done: number) => Promise<void>,
): AsyncGenerator<Uint8Array> {
    const size = properties.reduce((sum, property) => sum + property.size, 0);
    for (let first = 0; first < count; first += AT_ONCE) {
        const some = Math.min(AT_ONCE, count - first);
        const view = new DataView(new ArrayBuffer(some * size));
        for (let row = 0, at = 0; row < some; row += 1) {
            for (const property of properties) {
                property.write(view, at, numberOf(first + row));
                at += property.size;
            }
        }
        yield new Uint8Array(view.buffer);
        await pause(first + some);
    }
}

/** The place of a corner, or of a point in a cloud. Far from zero, 32 bits would be too few for it. */
function placeOf({ points, origin, triangles }: Model): Property {
    const isFar = origin.some(Boolean);
    const kind = isFar ? "double" : "float";
    return {
        head: ["x", "y", "z"].map((axis) => `property ${kind} ${axis}`).join("\n"),
        size: isFar ? 24 : 12,
        write(view, at, corner) {
            const point = (triangles.length > 0 ? triangles[corner] : corner) * 3;
            for (let axis = 0; axis < 3; axis += 1) {
                if (isFar) view.setFloat64(at + axis * 8, points[point + axis] + origin[axis], true);
                else view.setFloat32(at + axis * 4, points[point + axis], true);
            }
        },
    };
}

function normalOf(normals: Numbers | undefined): Property | undefined {
    if (!normals) return undefined;
    return {
        head: ["nx", "ny", "nz"].map((axis) => `property float ${axis}`).join("\n"),
        size: 12,
        write(view, at, corner) {
            const way = normalIn(normals[corner]);
            for (let axis = 0; axis < 3; axis += 1) view.setFloat32(at + axis * 4, way[axis], true);
        },
    };
}

function colorOf(colors: Numbers | undefined): Property | undefined {
    if (!colors) return undefined;
    return {
        head: ["red", "green", "blue", "alpha"].map((part) => `property uchar ${part}`).join("\n"),
        size: 4,
        write: (view, at, corner) => view.setUint32(at, colors[corner], true),
    };
}

const threeOf = (numbers: Numbers): Property => ({
    head: "property list uchar int vertex_indices",
    size: 13,
    write(view, at, triangle) {
        view.setUint8(at, 3);
        for (let corner = 0; corner < 3; corner += 1) {
            view.setInt32(at + 1 + corner * 4, numbers[triangle * 3 + corner], true);
        }
    },
});

/** Where the corners of a triangle are on the picture. Here that begins at its lower edge. */
function uvsOf(uvs: Floats | undefined): Property | undefined {
    if (!uvs) return undefined;
    return {
        head: "property list uchar float texcoord",
        size: 25,
        write(view, at, triangle) {
            view.setUint8(at, 6);
            for (let corner = 0; corner < 3; corner += 1) {
                const from = triangle * 6 + corner * 2;
                view.setFloat32(at + 1 + corner * 8, uvs[from], true);
                view.setFloat32(at + 5 + corner * 8, 1 - uvs[from + 1], true);
            }
        },
    };
}
