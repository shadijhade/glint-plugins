// The pictures of a model as others can read them: a PNG or a JPEG. All else is made a PNG.

import { isForPerson, pictureOf } from "glint";
import type { Material, Texture } from "../model/model.ts";

export interface Picture {
    readonly bytes: Uint8Array<ArrayBuffer>;
    readonly type: "png" | "jpg";
}

const PNG = [0x89, 0x50, 0x4e, 0x47];
const JPEG = [0xff, 0xd8, 0xff];

const beginsWith = (bytes: Uint8Array, first: readonly number[]): boolean =>
    first.every((byte, at) => bytes[at] === byte);

/** The pictures of all `materials`. One that nobody can read is left out. */
export async function picturesOf(materials: readonly Material[]): Promise<Map<Texture, Picture>> {
    const pictures = new Map<Texture, Picture>();
    for (const texture of new Set(materials.flatMap(({ picture }) => picture ?? []))) {
        const { bytes } = texture;
        try {
            if (beginsWith(bytes, JPEG)) pictures.set(texture, { bytes, type: "jpg" });
            else if (beginsWith(bytes, PNG)) pictures.set(texture, { bytes, type: "png" });
            else pictures.set(texture, { bytes: await pictureOf(bytes).encode("png"), type: "png" });
        } catch (error) {
            if (!isForPerson(error)) throw error;
        }
    }
    return pictures;
}
