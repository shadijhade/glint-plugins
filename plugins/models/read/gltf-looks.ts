// The materials of a glTF, with their pictures.

import { brightness, shownAs } from "../draw/light.ts";
import { colorOf } from "../model/colors.ts";
import { WHITE, type Beyond, type Material, type Numbers, type Texture, type Vector } from "../model/model.ts";
import { say } from "../words.ts";
import { notesOn, pictureBeside } from "./beside.ts";
import { dataIn, entryAt, type Entries, type GltfFile, type PictureUse } from "./gltf-file.ts";
import { decoded } from "./text.ts";

/** A material, which of the places that a corner has on pictures is meant for its own, and how that is moved. */
export interface Look {
    readonly material: Material;
    readonly places: string;
    readonly move?: (across: number, down: number) => readonly [across: number, down: number];
}

/** How the pictures go on beyond their edges. */
const BEYOND = new Map<number | undefined, Beyond>([
    [33071, "edge"],
    [33648, "mirrored"],
]);

export class GltfLooks {
    readonly #file: GltfFile;
    readonly #looks = new Map<number | undefined, Promise<Look>>();
    readonly #pictures = new Map<number, Promise<Texture | undefined>>();
    readonly #missing = new Set<string>();
    #hasPacked = false;

    constructor(file: GltfFile) {
        this.#file = file;
    }

    /** The look with this `number`. Without one it is white. */
    of(number: number | undefined): Promise<Look> {
        const look = this.#looks.get(number) ?? this.#read(number);
        this.#looks.set(number, look);
        return look;
    }

    async #read(number: number | undefined): Promise<Look> {
        if (number === undefined) return { material: WHITE, places: "" };
        const {
            name = "",
            extensions,
            alphaMode,
            alphaCutoff = 0.5,
            ...rest
        } = entryAt(this.#file.json.materials, number);
        const { baseColorFactor, baseColorTexture, ...surface } = rest.pbrMetallicRoughness ?? {};
        const old = extensions?.KHR_materials_pbrSpecularGlossiness;
        const [red, green, blue, solid] = old?.diffuseFactor ?? baseColorFactor ?? [1, 1, 1, 1];
        const use = old?.diffuseTexture ?? baseColorTexture;
        // Where a picture says what is metal, most of it isn't.
        const isMixed = surface.metallicRoughnessTexture !== undefined || old !== undefined;
        const material = {
            name,
            color: [shownAs(red), shownAs(green), shownAs(blue)] satisfies Vector,
            solid: alphaMode === "BLEND" ? solid : 1,
            picture: use && (await this.#picture(use.index)),
            cut: alphaMode === "MASK" ? alphaCutoff : undefined,
            isClear: alphaMode === "BLEND",
            rough: isMixed ? 0.6 : (surface.roughnessFactor ?? 1),
            metal: isMixed ? 0 : (surface.metallicFactor ?? 1),
            isLit: extensions?.KHR_materials_unlit !== undefined,
        };
        return { material, places: `TEXCOORD_${placesOf(use)}`, move: movedBy(use) };
    }

    #picture(number: number): Promise<Texture | undefined> {
        const picture = this.#pictures.get(number) ?? this.#readPicture(number);
        this.#pictures.set(number, picture);
        return picture;
    }

    async #readPicture(number: number): Promise<Texture | undefined> {
        const { json, item } = this.#file;
        const { extensions, source = extensions?.EXT_texture_webp?.source, sampler } = entryAt(json.textures, number);
        if (source === undefined) {
            this.#hasPacked = true;
            return undefined;
        }
        const { uri, bufferView, name = "" } = entryAt(json.images, source);
        const { wrapS, wrapT } = sampler === undefined ? {} : entryAt(json.samplers, sampler);
        const beyond = [BEYOND.get(wrapS) ?? "again", BEYOND.get(wrapT) ?? "again"] as const;
        if (uri === undefined) return { name, bytes: await this.#file.view(bufferView ?? -1), beyond };
        const bytes = dataIn(uri);
        return bytes ? { name, bytes, beyond } : pictureBeside(item, decoded(uri), beyond, this.#missing);
    }

    /** Which pictures aren't shown, in words for the person. */
    notes(): string[] {
        const packed = say("Its pictures are packed as KTX2, which can't be shown here");
        return [...notesOn(this.#missing), ...(this.#hasPacked ? [packed] : [])];
    }
}

/** The colors of points on their `material`. In the file they are brightnesses. */
export function colorsOn({ color, solid, isClear }: Material, { values, size }: Entries): Numbers {
    const ofMaterial = color.map(brightness);
    return Uint32Array.from({ length: values.length / size }, (_, point) => {
        const own = values.subarray(point * size, point * size + size);
        const [red, green, blue] = ofMaterial.map((bright, part) => shownAs(bright * own[part]));
        // How solid a point is counts only where the material says that one can see through it.
        return colorOf(red, green, blue, isClear && size === 4 ? solid * own[3] : solid);
    });
}

const placesOf = (use: PictureUse | undefined): number =>
    use?.extensions?.KHR_texture_transform?.texCoord ?? use?.texCoord ?? 0;

/** How a place is moved, turned and scaled before it is looked up on the picture. Mostly it isn't. */
function movedBy(use: PictureUse | undefined): Look["move"] {
    const move = use?.extensions?.KHR_texture_transform;
    if (!move) return undefined;
    const { offset = [0, 0], rotation = 0, scale = [1, 1] } = move;
    const [sine, cosine] = [Math.sin(rotation), Math.cos(rotation)];
    return (across, down) => {
        const [x, y] = [across * scale[0], down * scale[1]];
        return [cosine * x + sine * y + offset[0], cosine * y - sine * x + offset[1]];
    };
}
