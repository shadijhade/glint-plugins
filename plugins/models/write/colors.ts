// The colors of a model as formats have them that keep them in another way than `Model` does.

import { colorOf, colorOfMaterial, isColored } from "../model/colors.ts";
import { PLAIN, WHITE, type Material, type Model, type Numbers } from "../model/model.ts";

const ALL_WHITE = colorOf(1, 1, 1);

/** Whether the file of a model says nothing about how that looks. */
export const isPlain = ({ corners, materials }: Model): boolean =>
    !corners.colors && materials.every(({ color, picture }) => color === PLAIN.color && !picture);

/** Whether a color lies over a picture on it, as in games, where one picture is there in many colors. */
export function isTinted({ materials, materialOf, corners: { colors } }: Model): boolean {
    if (!materials.some(({ picture }) => picture)) return false;
    const own = materials.map((material) => (material.picture ? colorOfMaterial(material) : ALL_WHITE));
    if (!colors) return own.some((color) => color !== ALL_WHITE);
    return colors.some((color, corner) => {
        const number = materialOf ? materialOf[Math.trunc(corner / 3)] : 0;
        return materials[number].picture !== undefined && (color || own[number]) !== ALL_WHITE;
    });
}

/** The same model without the materials that no triangle has, and without pictures on which no corner has a place. */
export function tidied(model: Model): Model {
    const { materialOf, corners } = model;
    const used = materialOf ? [...new Set(materialOf)].sort((one, other) => one - other) : [0];
    const materials = used.map((number) => model.materials[number]);
    const numbers = new Uint32Array(model.materials.length);
    for (const [number, before] of used.entries()) numbers[before] = number;
    return {
        ...model,
        materials: corners.uvs ? materials : materials.map((material) => ({ ...material, picture: undefined })),
        materialOf: materialOf && materialOf.map((number) => numbers[number]),
    };
}

/** The color of each corner: its own, or else that of its material. A plain model has none. */
export function colorsOfCorners(model: Model): Numbers | undefined {
    if (isPlain(model)) return undefined;
    const { corners, triangles, materials, materialOf, points } = model;
    const colors = new Uint32Array(triangles.length || points.length / 3);
    const ofMaterials = materials.map(colorOfMaterial);
    for (let corner = 0; corner < colors.length; corner += 1) {
        const own = corners.colors ? corners.colors[corner] : 0;
        colors[corner] = own || ofMaterials[materialOf ? materialOf[Math.trunc(corner / 3)] : 0];
    }
    return colors;
}

/**
 * The same model for formats that multiply the color of a corner with that of its material. In a `Model` it stands in
 * its place, so here a material is white where the corners have colors, and corners are white where they have none.
 *
 * An OBJ has colors for all of its points or for none, and no room in them for how solid they are. So for one,
 * `isObj`, corners have the color of their material instead, and the material says how solid they are.
 */
export function multiplied(model: Model, isObj = false): Model {
    const { colors } = model.corners;
    if (!colors) return model;
    if (model.triangles.length === 0) {
        return { ...model, corners: { ...model.corners, colors: colors.map((color) => color || ALL_WHITE) } };
    }
    const materials = [...model.materials];
    const whites = new Map<number, number>();
    const materialOf = new Uint32Array(colors.length / 3);
    const corners = new Uint32Array(colors.length).fill(ALL_WHITE);
    for (let number = 0; number < materialOf.length; number += 1) {
        const own = model.materialOf ? model.materialOf[number] : 0;
        const at = number * 3;
        materialOf[number] = own;
        if (!isColored(colors, at) && (!isObj || materials[own].picture)) continue;
        for (let corner = at; corner < at + 3; corner += 1) {
            corners[corner] = colors[corner] || colorOfMaterial(materials[own]);
        }
        const isClear = (corners[at] & corners[at + 1] & corners[at + 2]) >>> 24 < 255;
        const solid = isObj ? Math.max(...[0, 1, 2].map((corner) => corners[at + corner] >>> 24)) : 255;
        const key = (own * 2 + Number(isClear)) * 256 + solid;
        const white = whites.get(key) ?? whiteOf(materials, own, isClear, solid / 255);
        whites.set(key, white);
        materialOf[number] = white;
    }
    return { ...model, materials, materialOf, corners: { ...model.corners, colors: corners } };
}

/** The number of a material that is as the one called `own`, but white and this `solid`. If there is none, it is added. */
function whiteOf(materials: Material[], own: number, isClear: boolean, solid: number): number {
    const material = materials[own];
    const isWhite = material.color === WHITE.color && material.solid === solid;
    if (isWhite && (material.isClear === true || !isClear)) return own;
    return materials.push({ ...material, color: WHITE.color, solid, isClear: isClear || material.isClear }) - 1;
}
