// The materials of a GLB, and which of its pictures lie on them.

import { brightness } from "../draw/light.ts";
import type { Beyond, Material, Texture } from "../model/model.ts";
import type { Picture } from "./pictures.ts";

const BEYOND: Record<Beyond, number> = { again: 10497, mirrored: 33648, edge: 33071 };

/** What stands in the JSON about how a model looks. The bytes of the first picture are in the view `firstView`. */
export function looksOf(materials: readonly Material[], pictures: Map<Texture, Picture>, firstView: number): object {
    const textures = [...pictures.keys()];
    const looks = {
        materials: materials.map((material) =>
            lookOf(
                material,
                textures.findIndex((one) => one === material.picture),
            ),
        ),
        extensionsUsed: materials.some(({ isLit }) => isLit) ? ["KHR_materials_unlit"] : undefined,
    };
    if (textures.length === 0) return looks;
    return {
        ...looks,
        textures: textures.map((_, source) => ({ source, sampler: source })),
        samplers: textures.map(({ beyond }) => ({ wrapS: BEYOND[beyond[0]], wrapT: BEYOND[beyond[1]] })),
        images: [...pictures].map(([{ name }, { type }], number) => ({
            name: name || undefined,
            mimeType: type === "png" ? "image/png" : "image/jpeg",
            bufferView: firstView + number,
        })),
    };
}

function lookOf({ name, color, solid, rough, metal, cut, isClear, isLit }: Material, texture: number): object {
    const isMasked = cut !== undefined;
    return {
        name: name || undefined,
        pbrMetallicRoughness: {
            baseColorFactor: [...color.map(brightness), solid],
            baseColorTexture: texture < 0 ? undefined : { index: texture },
            metallicFactor: metal,
            roughnessFactor: rough,
        },
        alphaMode: isMasked ? "MASK" : isClear || solid < 1 ? "BLEND" : undefined,
        alphaCutoff: cut,
        // Whether all triangles face outwards isn't sure for most models.
        doubleSided: true,
        extensions: isLit ? { KHR_materials_unlit: {} } : undefined,
    };
}
