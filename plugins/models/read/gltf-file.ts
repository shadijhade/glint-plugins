// What stands in a glTF or a GLB: its JSON, as far as it is about shapes and colors, and the numbers it leads to.

import type { Item } from "glint";
import { tooLarge } from "../memory.ts";
import type { About, Floats, Numbers } from "../model/model.ts";
import { say } from "../words.ts";
import { besideOf, morePictures } from "./beside.ts";
import { CHAR, FLOAT, SHORT, UCHAR, UINT, USHORT, type Kind } from "./kinds.ts";
import { decoded } from "./text.ts";

export interface Gltf {
    readonly asset?: {
        readonly generator?: string;
        readonly extras?: { readonly title?: string; readonly author?: string };
    };
    readonly scene?: number;
    readonly scenes?: readonly { readonly nodes?: readonly number[] }[];
    readonly nodes?: readonly Node[];
    readonly meshes?: readonly Mesh[];
    readonly skins?: readonly { readonly joints: readonly number[]; readonly inverseBindMatrices?: number }[];
    readonly accessors?: readonly Accessor[];
    readonly bufferViews?: readonly BufferView[];
    readonly buffers?: readonly { readonly uri?: string }[];
    readonly materials?: readonly GltfMaterial[];
    readonly textures?: readonly GltfTexture[];
    readonly images?: readonly { readonly name?: string; readonly uri?: string; readonly bufferView?: number }[];
    readonly samplers?: readonly { readonly wrapS?: number; readonly wrapT?: number }[];
    readonly animations?: readonly object[];
    readonly extensionsRequired?: readonly string[];
}

export interface Node {
    readonly name?: string;
    readonly children?: readonly number[];
    readonly mesh?: number;
    readonly skin?: number;
    readonly matrix?: readonly number[];
    readonly translation?: readonly [number, number, number];
    readonly rotation?: readonly [number, number, number, number];
    readonly scale?: readonly [number, number, number];
    readonly weights?: readonly number[];
    readonly extensions?: {
        /** Has the mesh in many places at once, each with a TRANSLATION, a ROTATION and a SCALE. */
        readonly EXT_mesh_gpu_instancing?: { readonly attributes: Attributes };
    };
}

interface Mesh {
    readonly name?: string;
    readonly primitives?: readonly Primitive[];
    /** How much each target changes it. A node can have weights of its own for its mesh. */
    readonly weights?: readonly number[];
}

/** The accessors of what points have, by names such as "POSITION". */
export type Attributes = Readonly<Record<string, number>>;

export interface Primitive {
    readonly attributes?: Attributes;
    /** What can be added to the attributes, such as a smile to a face. */
    readonly targets?: readonly Attributes[];
    readonly indices?: number;
    readonly material?: number;
    readonly mode?: number;
}

interface Accessor {
    readonly bufferView?: number;
    readonly byteOffset?: number;
    readonly componentType: number;
    readonly normalized?: boolean;
    readonly count: number;
    readonly type: string;
    readonly min?: readonly number[];
    readonly max?: readonly number[];
    readonly sparse?: {
        readonly count: number;
        readonly indices: { readonly bufferView: number; readonly byteOffset?: number; readonly componentType: number };
        readonly values: { readonly bufferView: number; readonly byteOffset?: number };
    };
}

interface BufferView {
    readonly buffer: number;
    readonly byteOffset?: number;
    readonly byteLength: number;
    readonly byteStride?: number;
}

export interface GltfMaterial {
    readonly name?: string;
    readonly pbrMetallicRoughness?: {
        readonly baseColorFactor?: readonly number[];
        readonly baseColorTexture?: PictureUse;
        readonly metallicFactor?: number;
        readonly roughnessFactor?: number;
        readonly metallicRoughnessTexture?: PictureUse;
    };
    readonly normalTexture?: object;
    readonly occlusionTexture?: object;
    readonly emissiveTexture?: object;
    readonly alphaMode?: "OPAQUE" | "MASK" | "BLEND";
    readonly alphaCutoff?: number;
    readonly extensions?: {
        readonly KHR_materials_unlit?: object;
        /** How materials were written before glTF had metal and roughness for all of them. */
        readonly KHR_materials_pbrSpecularGlossiness?: {
            readonly diffuseFactor?: readonly number[];
            readonly diffuseTexture?: PictureUse;
        };
    };
}

/** A picture on a material, and which of the places that the corners have on pictures are meant for it. */
export interface PictureUse {
    readonly index: number;
    readonly texCoord?: number;
    readonly extensions?: { readonly KHR_texture_transform?: PictureMove };
}

export interface PictureMove {
    readonly offset?: readonly [number, number];
    readonly rotation?: number;
    readonly scale?: readonly [number, number];
    readonly texCoord?: number;
}

interface GltfTexture {
    readonly source?: number;
    readonly sampler?: number;
    readonly extensions?: { readonly EXT_texture_webp?: { readonly source: number } };
}

/** The numbers of an accessor: `size` of them for each of its entries. */
export interface Entries {
    readonly values: Floats | Numbers;
    readonly size: number;
}

/** Reads bytes of a buffer, wherever it is. */
type Source = (at: number, length: number) => Promise<Uint8Array<ArrayBuffer>>;

/** The number that stands for ordinary numbers. The other kinds are whole ones. */
export const FLOATS = 5126;

const KINDS = new Map<number, Kind>([
    [5120, CHAR],
    [5121, UCHAR],
    [5122, SHORT],
    [5123, USHORT],
    [5125, UINT],
    [FLOATS, FLOAT],
]);

const SIZES: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

/** The most bytes of JSON that are read. As a text and as objects they take several times that much memory. */
const MOST_JSON = 100 << 20;

/** "glTF", "JSON" and "BIN" as numbers. */
const [MAGIC, JSON_CHUNK, BINARY_CHUNK] = [0x46546c67, 0x4e4f534a, 0x004e4942];

/** The entry that another one names by its number. */
export function entryAt<Of>(list: readonly Of[] | undefined, number: number): Of {
    const entry = list?.[number];
    if (entry === undefined) throw new Error(say("It is broken, as a part is missing that another one needs"));
    return entry;
}

/** What a node has: triangles, and also lines or points. */
export const primitivesOf = ({ meshes }: Gltf, { mesh }: Node): readonly Primitive[] =>
    mesh === undefined ? [] : (entryAt(meshes, mesh).primitives ?? []);

/** How much each target changes the mesh of a node. */
export const weightsOf = ({ meshes }: Gltf, { mesh, weights }: Node): readonly number[] =>
    weights ?? (mesh === undefined ? [] : (entryAt(meshes, mesh).weights ?? []));

export async function openGltf(item: Item): Promise<GltfFile> {
    const head = viewOf(await item.bytes(0, 20));
    const isBinary = head.byteLength === 20 && head.getUint32(0, true) === MAGIC;
    const size = isBinary ? head.getUint32(12, true) : item.size;
    if (Math.min(size, item.size) > MOST_JSON) throw tooLarge();
    if (!isBinary) return new GltfFile(item, await item.text(), []);
    if (head.getUint32(4, true) !== 2 || head.getUint32(16, true) !== JSON_CHUNK) {
        throw new Error(say("It is of an old version of glTF, which can't be read here"));
    }
    const text = new TextDecoder().decode(await item.bytes(20, size));
    const next = viewOf(await item.bytes(20 + size, 8));
    // Where the file ends there, its data are cut off, and that is found out once they are read.
    const hasData = next.byteLength < 8 || next.getUint32(4, true) === BINARY_CHUNK;
    return new GltfFile(item, text, hasData ? [28 + size] : []);
}

export class GltfFile {
    readonly item: Item;
    readonly json: Gltf;
    /** Where the buffers begin that are in the file itself. That is the first one of a GLB at most. */
    readonly #inside: readonly number[];
    readonly #sources = new Map<number, Promise<Source>>();
    readonly #views = new Map<number, Promise<Uint8Array<ArrayBuffer>>>();

    constructor(item: Item, text: string, inside: readonly number[]) {
        this.item = item;
        this.#inside = inside;
        const json: Gltf | undefined = parsed(text);
        if (!json?.asset) throw new Error(say("It isn't a 3D model"));
        this.json = json;
    }

    /** The bytes of a part of the data. */
    view(number: number): Promise<Uint8Array<ArrayBuffer>> {
        const known = this.#views.get(number);
        if (known) return known;
        const { buffer, byteOffset = 0, byteLength } = entryAt(this.json.bufferViews, number);
        const source = this.#sources.get(buffer) ?? this.#sourceOf(buffer);
        this.#sources.set(buffer, source);
        const bytes = source.then((read) => read(byteOffset, byteLength));
        this.#views.set(number, bytes);
        return bytes;
    }

    async #sourceOf(buffer: number): Promise<Source> {
        const { uri } = entryAt(this.json.buffers, buffer);
        if (uri === undefined) {
            const begin = entryAt(this.#inside, buffer);
            return (at, length) => this.item.bytes(begin + at, length);
        }
        const bytes = dataIn(uri);
        if (bytes) return async (at, length) => bytes.subarray(at, at + length);
        const file = await besideOf(this.item, decoded(uri));
        if (!file) throw new Error(say("“{name}” is missing, which has the shape of it", { name: decoded(uri) }));
        return (at, length) => file.bytes(at, length);
    }

    /** All numbers of an accessor. */
    async entries(number: number): Promise<Entries> {
        const accessor = entryAt(this.json.accessors, number);
        const { bufferView, byteOffset = 0, componentType, normalized, count, type, sparse } = accessor;
        const [kind, size] = [kindOf(componentType), SIZES[type] ?? 1];
        const full = normalized ? kind.full : undefined;
        const { byteStride } = bufferView === undefined ? {} : entryAt(this.json.bufferViews, bufferView);
        const stride = byteStride ?? kind.size * size;
        const all = bufferView === undefined ? undefined : viewOf(await this.view(bufferView));
        const end = byteOffset + (count - 1) * stride + kind.size * size;
        if (all && end > all.byteLength) throw new Error(say("It is cut off"));
        const values = kind === UINT ? new Uint32Array(count * size) : new Float32Array(count * size);
        for (let entry = 0; all && entry < count; entry += 1) {
            readEntry(values, entry * size, size, all, byteOffset + entry * stride, kind, full);
        }
        if (!sparse) return { values, size };
        // Only some entries stand there, with their numbers. The others are 0, or as before.
        const { indices, values: changed } = sparse;
        const [numbers, view] = [
            viewOf(await this.view(indices.bufferView)),
            viewOf(await this.view(changed.bufferView)),
        ];
        const numberKind = kindOf(indices.componentType);
        for (let change = 0; change < sparse.count; change += 1) {
            const entry = numberKind.read(numbers, (indices.byteOffset ?? 0) + change * numberKind.size, true);
            const from = (changed.byteOffset ?? 0) + change * kind.size * size;
            readEntry(values, entry * size, size, view, from, kind, full);
        }
        return { values, size };
    }
}

/** Reads the numbers of an entry. Where they are parts of a whole, `full` is the one that stands for 1. */
function readEntry(
    values: Floats | Numbers,
    at: number,
    size: number,
    view: DataView,
    from: number,
    { size: step, read }: Kind,
    full: number | undefined,
): void {
    for (let part = 0; part < size; part += 1) {
        const number = read(view, from + part * step, true);
        // The lowest number of a kind is a little less than -1, and means that.
        values[at + part] = full === undefined ? number : Math.max(number / full, -1);
    }
}

function kindOf(type: number): Kind {
    const kind = KINDS.get(type);
    if (!kind) throw new Error(say("It has numbers of a kind that glTF doesn't have"));
    return kind;
}

function parsed(text: string): Gltf | undefined {
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}

/** What a file says of itself. In a glTF the unit is always the meter, and y goes up. */
export function aboutOf({ asset, animations = [], materials = [] }: Gltf): Omit<About, "broken" | "notes"> {
    const { title, author } = asset?.extras ?? {};
    const hasMorePictures = materials.some(
        ({ normalTexture, occlusionTexture, emissiveTexture, pbrMetallicRoughness }) =>
            normalTexture ?? occlusionTexture ?? emissiveTexture ?? pbrMetallicRoughness?.metallicRoughnessTexture,
    );
    const unread = [
        ...(animations.length > 0 ? [say("Its animations stay behind")] : []),
        ...(hasMorePictures ? [morePictures()] : []),
    ];
    return { unit: 1000, up: "y", madeWith: asset?.generator, title, author, unread };
}

/** The bytes that stand in an address such as "data:application/octet-stream;base64,AAAA", or nothing. */
export function dataIn(uri: string): Uint8Array<ArrayBuffer> | undefined {
    const [, encoding, data] = /^data:[^,]*?(;base64)?,(.*)$/s.exec(uri) ?? [];
    if (data === undefined) return undefined;
    return encoding ? Uint8Array.fromBase64(decoded(data)) : new TextEncoder().encode(decoded(data));
}

const viewOf = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
