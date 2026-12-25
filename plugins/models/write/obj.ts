// Writes OBJ: lists of points, of places on pictures and of normals, and triangles that name them. The materials are in
// an MTL beside it.

import { bitsOf, columnsOf, joinRows, type Joined } from "../model/joined.ts";
import type { Corners, Material, Model, Numbers } from "../model/model.ts";
import { normalIn, normalsFor } from "../model/normals.ts";
import type { Pause } from "../pause.ts";
import { UNITS } from "../read/obj.ts";
import { inOneWord, joinedLines, mostOf, numbersUpTo } from "./text.ts";

/** A material as an MTL has it: with the name that the OBJ calls it by, and that of its picture's file. */
export interface NamedMaterial {
    readonly material: Material;
    readonly name: string;
    readonly picture?: string;
}

/** The materials of a model, with names that are different from each other. */
export function namedMaterials(materials: readonly Material[], pictureOf: (material: Material) => string | undefined) {
    const names = new Set<string>();
    return materials.map((material, at): NamedMaterial => {
        const own = inOneWord(material.name) || `material_${at + 1}`;
        let name = own;
        for (let number = 2; names.has(name); number += 1) name = `${own}_${number}`;
        names.add(name);
        return { material, name, picture: pictureOf(material) };
    });
}

/** The text of the MTL for the `materials` of a `model`. */
export function mtlOf(model: Model, materials: readonly NamedMaterial[]): string {
    const clamped = clampedIn(model);
    const lines = materials.flatMap(({ material, name, picture }) => {
        const { color, solid, rough, metal, cut, isClear } = material;
        const map = clamped.has(material) ? `-clamp on ${picture}` : picture;
        const shine = Math.min(2 / Math.max(rough, 0.2) ** 4 - 2, 1000);
        return [
            "",
            `newmtl ${name}`,
            `Kd ${color.map((part) => Number(part.toFixed(6))).join(" ")}`,
            `Ns ${Number(shine.toFixed(3))}`,
            `d ${Number(solid.toFixed(4))}`,
            `Pr ${Number(rough.toFixed(4))}`,
            `Pm ${Number(metal.toFixed(4))}`,
            "illum 2",
            ...(picture ? [`map_Kd ${map}`] : []),
            ...(picture && (cut !== undefined || isClear) ? [`map_d ${map}`] : []),
        ];
    });
    return ["# Written by Models for Glint", ...lines, ""].join("\n");
}

/** The materials whose picture ends at its edges while triangles go on beyond them. Not every program can read that. */
function clampedIn({ materials, materialOf, corners: { uvs } }: Model): Set<Material> {
    const clamped = new Set<Material>();
    for (let at = 0; uvs && at < uvs.length; at += 1) {
        if (Math.abs(uvs[at] - 0.5) < 0.501) continue;
        const material = materials[materialOf ? materialOf[Math.trunc(at / 6)] : 0];
        if (material.picture?.beyond.every((beyond) => beyond === "edge")) clamped.add(material);
    }
    return clamped;
}

/** The text of an OBJ. Its materials are in the file called `library`, if there is one. */
export function objOf(model: Model, materials: readonly NamedMaterial[], library: string | undefined, pause: Pause) {
    const lines = objLines(model, materials, library);
    return joinedLines(lines, model.points.length / 3 + model.triangles.length / 3, pause);
}

function* objLines(model: Model, materials: readonly NamedMaterial[], library: string | undefined): Generator<string> {
    const { triangles, parts, corners, materialOf } = model;
    yield* headLines(model);
    if (library) yield `mtllib ${library}\n`;
    if (triangles.length === 0) {
        yield* pointLines(
            model,
            Uint32Array.from({ length: model.points.length / 3 }, (_, point) => point),
        );
        return;
    }
    const points = joinRows([...columnsOf(triangles), ...columnsOf(corners.colors)], triangles.length);
    const uvs = corners.uvs && joinRows(columnsOf(bitsOf(corners.uvs), 2), triangles.length);
    // Where only some corners have a normal of their own, the others have that of their surface.
    const ways = corners.normals && normalsFor(model);
    const normals = ways && joinRows(columnsOf(ways), triangles.length);
    yield* pointLines(model, points.firsts);
    yield* uvLines(corners, uvs);
    yield* normalLines(ways, normals);
    let used = -1;
    for (const [number, { name, from, to }] of parts.entries()) {
        yield `o ${inOneWord(name) || `part_${number + 1}`}\n`;
        for (let triangle = from; triangle < to; triangle += 1) {
            const material = materialOf ? materialOf[triangle] : 0;
            if (library && material !== used) yield `usemtl ${materials[material].name}\n`;
            used = material;
            const three = [0, 1, 2].map((corner) => cornerText(triangle * 3 + corner, points, uvs, normals));
            yield `f ${three.join(" ")}\n`;
        }
    }
}

/** Says who has written it, and what its numbers mean unless they are millimeters with z up. */
function* headLines({ about: { unit, up } }: Model): Generator<string> {
    yield "# Written by Models for Glint\n";
    const [name] = Object.entries(UNITS).find(([, size]) => size === unit) ?? [];
    if (name && unit !== 1) yield `# File units = ${name}\n`;
    if (up === "y") yield "# Up axis: Y\n";
}

/** The points that these `corners` of triangles have, with their colors behind them. */
function* pointLines({ points, origin, triangles, corners }: Model, firsts: Numbers): Generator<string> {
    const write = numbersUpTo(mostOf(points));
    const { colors } = corners;
    for (const corner of firsts) {
        const at = (triangles.length > 0 ? triangles[corner] : corner) * 3;
        const [x, y, z] = [points[at] + origin[0], points[at + 1] + origin[1], points[at + 2] + origin[2]];
        yield `v ${write(x)} ${write(y)} ${write(z)}${colors ? colorText(colors[corner]) : ""}\n`;
    }
}

const colorText = (color: number): string =>
    [color, color >> 8, color >> 16].map((part) => ` ${((part & 255) / 255).toFixed(4)}`).join("");

function* uvLines({ uvs }: Corners, joined: Joined | undefined): Generator<string> {
    if (!uvs || !joined) return;
    const write = numbersUpTo(1);
    // Here a picture begins at its lower edge.
    for (const corner of joined.firsts) yield `vt ${write(uvs[corner * 2])} ${write(1 - uvs[corner * 2 + 1])}\n`;
}

function* normalLines(normals: Numbers | undefined, joined: Joined | undefined): Generator<string> {
    if (!normals || !joined) return;
    for (const corner of joined.firsts) {
        const [x, y, z] = normalIn(normals[corner]);
        yield `vn ${x.toFixed(4)} ${y.toFixed(4)} ${z.toFixed(4)}\n`;
    }
}

/** A corner with the numbers of its point, its place on the picture and its normal, such as 5/2/7. They begin at 1. */
function cornerText(corner: number, points: Joined, uvs?: Joined, normals?: Joined): string {
    const point = String(points.numbers[corner] + 1);
    if (!uvs && !normals) return point;
    const uv = uvs ? uvs.numbers[corner] + 1 : "";
    return normals ? `${point}/${uv}/${normals.numbers[corner] + 1}` : `${point}/${uv}`;
}
