// What a model wears in a picture: its own colors and materials, or others that show something about it.

import {
    PLAIN,
    type Floats,
    type Material,
    type Model,
    type Numbers,
    type Texture,
    type Vector,
} from "../model/model.ts";
import { brightness } from "./light.ts";
import type { Texels } from "./textures.ts";

export interface Coat {
    readonly surfaces: readonly Surface[];
    /** The surface of each triangle, by its number. Without this all have the first. */
    readonly surfaceOf?: Numbers;
    /** What the corners have, as in a model. */
    readonly colors?: Numbers;
    readonly uvs?: Floats;
    /** What is seen of a triangle from behind, if that is something else. */
    readonly back?: Surface;
}

/** What a material does with the light, in the numbers that are needed for that. */
export interface Surface {
    /** How much of the light it gives back, from 0 to 1. */
    readonly red: number;
    readonly green: number;
    readonly blue: number;
    readonly solid: number;
    readonly texels?: Texels;
    /** From this on, a place on the picture is there at all. */
    readonly cut: number;
    /** Whether something can be seen through it. */
    readonly isClear: boolean;
    /** How bright its highlight is, and how small: the power that the light is raised to. */
    readonly shine: number;
    readonly power: number;
    readonly metal: number;
    readonly isLit: boolean;
}

/** Colors that are told from each other by nearly everybody, for parts. */
const APART: readonly Vector[] = [
    [0.35, 0.6, 0.86],
    [0.95, 0.62, 0.27],
    [0.4, 0.74, 0.55],
    [0.86, 0.42, 0.46],
    [0.66, 0.55, 0.85],
    [0.91, 0.81, 0.42],
    [0.42, 0.75, 0.8],
    [0.85, 0.6, 0.77],
];

/** The color of something that is wrong, and of what is all right beside it. */
const WRONG: Vector = [0.93, 0.27, 0.24];
const RIGHT: Vector = [0.72, 0.76, 0.8];

/** The surface that a `material` has. */
export function surfaceOf(material: Material, texels?: Map<Texture, Texels>): Surface {
    const { color, solid, rough, metal, isLit = false, picture } = material;
    const [red, green, blue] = color.map(brightness);
    const power = Math.min(2 / Math.max(rough, 0.18) ** 4, 1900);
    // The smaller a highlight is, the brighter. What isn't metal gives back a twenty-fifth of a light.
    const shine = isLit ? 0 : Math.min((power + 2) / 200, 0.9);
    const cut = material.cut ?? (material.isClear ? 0.02 : 0);
    const isClear = material.isClear === true || solid < 1;
    return {
        red,
        green,
        blue,
        solid,
        cut,
        isClear,
        power,
        shine,
        metal,
        isLit,
        texels: picture && texels?.get(picture),
    };
}

const plain = (color: Vector): Surface => surfaceOf({ ...PLAIN, color });

/** A model as it is. */
export const coatOf = ({ materials, materialOf, corners }: Model, texels: Map<Texture, Texels>): Coat => ({
    surfaces: materials.map((material) => surfaceOf(material, texels)),
    surfaceOf: materialOf,
    colors: corners.colors,
    uvs: corners.uvs,
});

/** Only the shape of a model, without its colors. */
export const SHAPE: Coat = { surfaces: [surfaceOf(PLAIN)] };

/** The parts of a model, each in a color of its own. */
export function partsCoat({ parts, triangles }: Model): Coat {
    const surfaceOf = new Uint32Array(triangles.length / 3);
    for (const [number, { from, to }] of parts.entries()) surfaceOf.fill(number % APART.length, from, to);
    return { surfaces: APART.map(plain), surfaceOf };
}

/** A model in one color, and what is `wrong` with it in another: the triangles with a 1. So is the inside of it. */
export const faultsCoat = (wrong: Numbers): Coat => ({
    surfaces: [plain(RIGHT), plain(WRONG)],
    surfaceOf: wrong,
    back: plain(WRONG),
});
