// The points of a GLB: rows with all that a corner has, each written once, and the triangles in the order of their
// materials.

import { BRIGHT } from "../draw/light.ts";
import { bitsOf, columnsOf, joinRows } from "../model/joined.ts";
import type { Model, Numbers } from "../model/model.ts";
import { normalIn, normalsFor } from "../model/normals.ts";
import { partOfEach } from "../model/parts.ts";
import { firstFrom, sortedBy } from "../model/sorted.ts";

/** The kinds of numbers, as glTF calls them. */
export const [USHORT, UINT, FLOAT] = [5123, 5125, 5126];

/** One thing that every row has, such as its place: its name in glTF, and how it is written. */
export interface Attribute {
    readonly name: "POSITION" | "NORMAL" | "COLOR_0" | "TEXCOORD_0";
    readonly type: "VEC2" | "VEC3" | "VEC4";
    readonly kind: number;
    /** How many bytes it has. */
    readonly size: number;
    /** Writes that of a corner, or of a point in a cloud. */
    readonly write: (view: DataView, at: number, corner: number) => void;
}

export interface Rows {
    readonly attributes: readonly Attribute[];
    /** The row of each corner, and for each row a corner that has it. */
    readonly numbers: Numbers;
    readonly firsts: Numbers;
    /** The first row of each part, and how many rows there are behind that of the last one. */
    readonly starts: readonly number[];
}

/** The rows of a `model` whose colors are multiplied with its materials. No row belongs to two parts. */
export function rowsOf(model: Model): Rows {
    const { triangles, parts, points, corners } = model;
    const isCloud = triangles.length === 0;
    const normals = isCloud ? corners.normals : normalsFor(model);
    const attributes = attributesOf(model, normals);
    if (isCloud) {
        const firsts = Uint32Array.from({ length: points.length / 3 }, (_, point) => point);
        return { attributes, numbers: triangles, firsts, starts: [0, firsts.length] };
    }
    const partOf = parts.length > 1 ? new Uint32Array(triangles.length) : undefined;
    for (const [number, { from, to }] of parts.entries()) partOf?.fill(number, from * 3, to * 3);
    const columns = [triangles, partOf, normals, corners.colors].flatMap((values) => columnsOf(values));
    const { numbers, firsts } = joinRows([...columns, ...columnsOf(bitsOf(corners.uvs), 2)], triangles.length);
    // New rows come in the order of the triangles, so those of a part follow each other.
    const starts = parts.map(({ from }) => firstFrom(firsts, from * 3));
    return { attributes, numbers, firsts, starts: [...starts, firsts.length] };
}

function attributesOf({ points, triangles, corners }: Model, normals: Numbers | undefined): Attribute[] {
    const { colors, uvs } = corners;
    const place: Attribute = {
        name: "POSITION",
        type: "VEC3",
        kind: FLOAT,
        size: 12,
        write(view, at, corner) {
            const point = (triangles.length > 0 ? triangles[corner] : corner) * 3;
            for (let axis = 0; axis < 3; axis += 1) view.setFloat32(at + axis * 4, points[point + axis], true);
        },
    };
    const normal: Attribute | undefined = normals && {
        name: "NORMAL",
        type: "VEC3",
        kind: FLOAT,
        size: 12,
        write(view, at, corner) {
            const way = normalIn(normals[corner]);
            for (let axis = 0; axis < 3; axis += 1) view.setFloat32(at + axis * 4, way[axis], true);
        },
    };
    const color: Attribute | undefined = colors && {
        name: "COLOR_0",
        type: "VEC4",
        // With 16 bits for each brightness, dark colors stay as they are.
        kind: USHORT,
        size: 8,
        write(view, at, corner) {
            for (let part = 0; part < 4; part += 1) {
                const step = (colors[corner] >>> (part * 8)) & 255;
                view.setUint16(at + part * 2, Math.round((part < 3 ? BRIGHT[step] : step / 255) * 0xffff), true);
            }
        },
    };
    const uv: Attribute | undefined = uvs && {
        name: "TEXCOORD_0",
        type: "VEC2",
        kind: FLOAT,
        size: 8,
        write(view, at, corner) {
            view.setFloat32(at, uvs[corner * 2], true);
            view.setFloat32(at + 4, uvs[corner * 2 + 1], true);
        },
    };
    return [place, normal, color, uv].filter((attribute) => attribute !== undefined);
}

/** Triangles of one part with the same material: those from `from` up to `to` in the order of all. */
export interface Group {
    readonly part: number;
    readonly material: number;
    readonly from: number;
    readonly to: number;
}

/** Puts the triangles of each part in the order of their materials, and says where each of these begins. */
export function groupsOf(model: Model): { order: Numbers; groups: Group[] } {
    const { parts, materials } = model;
    const partOf = partOfEach(model);
    const materialOf = model.materialOf ?? new Uint32Array(partOf.length);
    const order = sortedBy(partOf, sortedBy(materialOf, undefined, materials.length), parts.length);
    const groups: Group[] = [];
    for (let from = 0, to = 0; from < order.length; from = to) {
        const [part, material] = [partOf[order[from]], materialOf[order[from]]];
        while (partOf[order[to]] === part && materialOf[order[to]] === material) to += 1;
        groups.push({ part, material, from, to });
    }
    return { order, groups };
}
