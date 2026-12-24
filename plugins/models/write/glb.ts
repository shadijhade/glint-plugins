// Writes GLB: a JSON that says what is in the file, and behind it the bytes of all points, triangles and pictures.

import { WHITE, type Model, type Numbers, type Part, type Texture, type Vector } from "../model/model.ts";
import type { Pause } from "../pause.ts";
import { isPlain, multiplied } from "./colors.ts";
import { looksOf } from "./glb-looks.ts";
import { groupsOf, rowsOf, UINT, USHORT, type Group, type Rows } from "./glb-rows.ts";
import type { Picture } from "./pictures.ts";

/** "glTF", "JSON" and "BIN" as numbers. */
const [MAGIC, JSON_CHUNK, BINARY_CHUNK] = [0x46546c67, 0x4e4f534a, 0x004e4942];

/** What a view of the data is for: points, or the numbers of points that make triangles. */
const [FOR_POINTS, FOR_TRIANGLES] = [34962, 34963];

/** The color of a model whose file doesn't say it. Without a material, viewers would take it for metal. */
const GRAY: Vector = [0.8, 0.8, 0.8];

/** How many rows are written at once. */
const AT_ONCE = 1 << 16;

/** All that goes into the file. Its head says how large it is, so this has to be known first. */
interface Plan {
    readonly model: Model;
    /** A cloud has one part, though it has no triangles. */
    readonly parts: readonly Part[];
    readonly rows: Rows;
    readonly order: Numbers;
    readonly groups: readonly Group[];
    /** How many bytes the number of a row has: 2 are enough where no part has many. */
    readonly numberSize: 2 | 4;
    readonly pictures: readonly Picture[];
}

export async function* glbOf(model: Model, all: Map<Texture, Picture>, pause: Pause): AsyncGenerator<Uint8Array> {
    const plan = planFor(model, [...all.values()]);
    const { views, size } = viewsOf(plan);
    const document = {
        ...sceneOf(plan),
        ...looksOf(plan.model.materials, all, views.length - all.size),
        bufferViews: views,
    };
    const json = new TextEncoder().encode(JSON.stringify({ ...document, buffers: [{ byteLength: size }] }));
    const jsonSize = padded(json.length);
    yield bytesOf(MAGIC, 2, 28 + jsonSize + size, jsonSize, JSON_CHUNK);
    yield json;
    // A chunk is filled up to a multiple of four bytes: with blanks here, and with zeros where it isn't a text.
    yield new Uint8Array(jsonSize - json.length).fill(32);
    yield bytesOf(size, BINARY_CHUNK);
    yield* dataOf(plan, pause);
}

const padded = (size: number): number => Math.ceil(size / 4) * 4;

const bytesOf = (...numbers: readonly number[]): Uint8Array => new Uint8Array(Uint32Array.from(numbers).buffer);

function planFor(source: Model, pictures: readonly Picture[]): Plan {
    const isCloud = source.triangles.length === 0;
    const own = isPlain(source) ? source.materials.map((one) => ({ ...one, color: GRAY })) : source.materials;
    // Nothing shines on a cloud, as its points face nowhere.
    const model = multiplied({ ...source, materials: isCloud ? [{ ...WHITE, isLit: true }] : own });
    const rows = rowsOf(model);
    const most = rows.starts.reduce((most, start, part) => Math.max(most, start - (rows.starts[part - 1] ?? 0)), 0);
    return {
        model,
        parts: isCloud ? [{ name: "", from: 0, to: 0 }] : model.parts,
        rows,
        ...groupsOf(model),
        // The highest number isn't for a row, but for the beginning of a new strip.
        numberSize: most <= 0xffff ? 2 : 4,
        pictures,
    };
}

/** Where everything stands in the data: each thing that rows have, the triangles, and the pictures. */
function viewsOf({ rows, order, numberSize, pictures }: Plan): { views: object[]; size: number } {
    const views: object[] = [];
    let size = 0;
    const add = (byteLength: number, about: object) => {
        views.push({ buffer: 0, byteOffset: size, byteLength, ...about });
        size += padded(byteLength);
    };
    for (const { size } of rows.attributes) {
        add(rows.firsts.length * size, { byteStride: size, target: FOR_POINTS });
    }
    if (order.length > 0) add(order.length * 3 * numberSize, { target: FOR_TRIANGLES });
    for (const { bytes } of pictures) add(bytes.length, {});
    return { views, size };
}

/** The nodes with their meshes, and where the numbers of these stand. */
function sceneOf(plan: Plan) {
    const { model, parts, rows, groups, numberSize } = plan;
    const { origin, about } = model;
    const { attributes, starts } = rows;
    const translation = origin.some(Boolean) ? origin : undefined;
    const places = parts.flatMap((_, part) =>
        attributes.map(({ name, type, kind, size }, bufferView) => ({
            bufferView,
            byteOffset: starts[part] * size,
            componentType: kind,
            normalized: kind === USHORT || undefined,
            count: starts[part + 1] - starts[part],
            type,
            ...(name === "POSITION" ? boundsOf(model, rows, part) : {}),
        })),
    );
    const numbers = groups.map(({ from, to }) => ({
        bufferView: attributes.length,
        byteOffset: from * 3 * numberSize,
        componentType: numberSize === 2 ? USHORT : UINT,
        count: (to - from) * 3,
        type: "SCALAR",
    }));
    const primitives = primitivesIn(plan);
    return {
        asset: { version: "2.0", generator: "Models for Glint", extras: { title: about.title, author: about.author } },
        scene: 0,
        scenes: [{ nodes: [...parts.keys()] }],
        nodes: parts.map(({ name }, mesh) => ({ name: name || undefined, mesh, translation })),
        meshes: parts.map(({ name }, part) => ({ name: name || undefined, primitives: primitives[part] })),
        accessors: [...places, ...numbers],
    };
}

/** What the mesh of each part is made of: a primitive for each of its materials, with the rows that the part has. */
function primitivesIn({ model, parts, rows: { attributes }, groups }: Plan): object[][] {
    const rowsOf = (part: number) =>
        Object.fromEntries(attributes.map(({ name }, at) => [name, part * attributes.length + at]));
    if (model.triangles.length === 0) return [[{ attributes: rowsOf(0), material: 0, mode: 0 }]];
    const primitives = parts.map((): object[] => []);
    for (const [number, { part, material }] of groups.entries()) {
        // The numbers of the triangles stand behind the rows of all parts.
        const indices = parts.length * attributes.length + number;
        primitives[part].push({ attributes: rowsOf(part), indices, material });
    }
    return primitives;
}

/** The box around the points of a part. A reader needs it to know how large everything is before it reads that. */
function boundsOf({ points, triangles }: Model, { firsts, starts }: Rows, part: number) {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let row = starts[part]; row < starts[part + 1]; row += 1) {
        const point = (triangles.length > 0 ? triangles[firsts[row]] : firsts[row]) * 3;
        for (let axis = 0; axis < 3; axis += 1) {
            const place = points[point + axis];
            if (place < min[axis]) min[axis] = place;
            if (place > max[axis]) max[axis] = place;
        }
    }
    return { min, max };
}

async function* dataOf({ rows, order, groups, numberSize, pictures }: Plan, pause: Pause): AsyncGenerator<Uint8Array> {
    const { attributes, firsts, starts, numbers } = rows;
    const all = attributes.length * firsts.length + order.length;
    let done = 0;
    for (const { size, write } of attributes) {
        for (let from = 0; from < firsts.length; from += AT_ONCE) {
            const some = firsts.subarray(from, from + AT_ONCE);
            const view = new DataView(new ArrayBuffer(some.length * size));
            for (let row = 0; row < some.length; row += 1) write(view, row * size, some[row]);
            yield new Uint8Array(view.buffer);
            await pause((done += some.length), all);
        }
    }
    for (const { part, from, to } of groups) {
        for (let begin = from; begin < to; begin += AT_ONCE) {
            const some = order.subarray(begin, Math.min(begin + AT_ONCE, to));
            const three = numberSize === 2 ? new Uint16Array(some.length * 3) : new Uint32Array(some.length * 3);
            // Each part counts its own rows.
            for (let at = 0; at < three.length; at += 1) {
                three[at] = numbers[some[Math.trunc(at / 3)] * 3 + (at % 3)] - starts[part];
            }
            yield new Uint8Array(three.buffer);
            await pause((done += some.length), all);
        }
    }
    yield filling(order.length * 3 * numberSize);
    for (const { bytes } of pictures) {
        yield bytes;
        yield filling(bytes.length);
    }
}

/** The zeros behind so many bytes, up to the next multiple of four. */
const filling = (size: number): Uint8Array => new Uint8Array(padded(size) - size);
