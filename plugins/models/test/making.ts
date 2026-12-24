// What the tests of Models share: Glint with the plugin in it, models built here, and a look at those that it reads.

import assert from "node:assert/strict";
import { startGlint, type FileData, type Glint, type Page } from "glint/test";
import plugin from "../main.ts";
import { Builder } from "../model/builder.ts";
import { boxOf, contentOf, sizeOf } from "../model/measure.ts";
import type { Model, Vector } from "../model/model.ts";
import manifest from "../plugin.json" with { type: "json" };
import { readModel } from "../read/open.ts";

type Options = Omit<Parameters<typeof startGlint>[0], "plugin" | "manifest">;
export type Files = NonNullable<Options["files"]>;

export const workbench = (options: Options): Promise<Glint> => startGlint({ plugin, manifest, ...options });

/** What the plugin reads of a file with this `name`. The `others` lie in the same folder, or in one below it. */
export async function read(name: string, data: FileData, others: Files = {}, options: Options = {}): Promise<Model> {
    const files = Object.entries({ [name]: data, ...others }).map(([name, data]) => [`D:\\${name}`, data]);
    const glint = await workbench({ ...options, files: Object.fromEntries(files) });
    return readModel(glint.item(`D:\\${name}`), async () => {});
}

/** Glint once the first of these `files` is converted, with these `fields` filled in: "New format" and so on. */
export async function converted(files: Files, fields: Record<string, string | number>): Promise<Glint> {
    const glint = await workbench({ files });
    const page = await glint.run("Convert…", Object.keys(files)[0]);
    for (const [field, value] of Object.entries(fields)) await page.fill(field, value);
    await page.press("Convert");
    assert.deepEqual([page.isOpen, page.notices], [false, ["The file is written"]]);
    return glint;
}

/** A triangle by its points. It is seen from where these go around against the clock. */
export type Triangle = readonly [Vector, Vector, Vector];

/** One without an area: its corners lie on a line. */
export const LINE: Triangle = [
    [1, 1, 1],
    [2, 1, 1],
    [3, 1, 1],
];

/** The 12 triangles of a box with these sides, seen from outside. The corner with the lowest numbers is at x, y, z. */
export function box([width, depth, height]: Vector, [x, y, z]: Vector = [0, 0, 0]): Triangle[] {
    const corner = (bits: number): Vector => [
        x + (bits & 1) * width,
        y + ((bits >> 1) & 1) * depth,
        z + (bits >> 2) * height,
    ];
    const sides = [
        [0, 2, 3, 1],
        [4, 5, 7, 6],
        [0, 1, 5, 4],
        [2, 6, 7, 3],
        [0, 4, 6, 2],
        [1, 3, 7, 5],
    ];
    return sides.flatMap((side): Triangle[] => {
        const [a, b, c, d] = side.map(corner);
        return [
            [a, b, c],
            [a, c, d],
        ];
    });
}

/**
 * A cube of 10 with a point in the middle of an edge that only the triangles on one side of it have. The gap to the
 * triangle on the other side is filled by one without area, as programs do it that cut bodies out of others.
 */
export function boxWithSliver(): Triangle[] {
    const whole = box([10, 10, 10]);
    const [from, top, to] = whole[9];
    const middle: Vector = [0, 5, 0];
    return [...without(whole, 9), [from, top, middle], [middle, top, to], [from, middle, to]];
}

/** A body that stands on this outline, 10 high. What is above and below isn't there. */
export function wallsAround(outline: readonly (readonly [x: number, y: number])[]): Triangle[] {
    return outline.flatMap(([x, y], at): Triangle[] => {
        const [nextX, nextY] = outline[(at + 1) % outline.length];
        const [low, next, high, nextHigh]: Vector[] = [
            [x, y, 0],
            [nextX, nextY, 0],
            [x, y, 10],
            [nextX, nextY, 10],
        ];
        return [
            [low, next, nextHigh],
            [low, nextHigh, high],
        ];
    });
}

/** The same triangle, seen from behind. */
export const turned = ([a, b, c]: Triangle): Triangle => [a, c, b];

/** The triangles but those with these numbers. */
export const without = (triangles: readonly Triangle[], ...numbers: number[]): Triangle[] =>
    triangles.filter((_, number) => !numbers.includes(number));

/** The lines that these triangles have in an OBJ. The `color` stands behind each point. */
export const objLines = (triangles: readonly Triangle[], color = ""): string =>
    triangles.map((one) => `${one.map((point) => `v ${point.join(" ")} ${color}`).join("\n")}\nf -3 -2 -1`).join("\n");

/** A model with these triangles. */
export function modelOf(triangles: readonly Triangle[]): Model {
    const builder = new Builder();
    for (const [a, b, c] of triangles) builder.add(builder.point(...a), builder.point(...b), builder.point(...c));
    return builder.finish({});
}

/** Where the points of the triangles are, or those of a cloud, as the file says it. */
export function placesIn({ points, triangles, origin }: Model): Vector[] {
    const numbers = triangles.length > 0 ? [...triangles] : Array.from({ length: points.length / 3 }, (_, at) => at);
    const along = (at: number) => rounded(points[at] + origin[at % 3]);
    return numbers.map((number) => [along(number * 3), along(number * 3 + 1), along(number * 3 + 2)]);
}

/** The sides of the box around a model. */
export const sidesIn = (model: Model): number[] => sizeOf(boxOf(model)).map(rounded);

/** How much is in a model. It is less than 0 when all of it faces inwards. */
export const volumeOf = (model: Model): number =>
    rounded(contentOf(model, [0, 0, 0], new Uint32Array(model.triangles.length / 3)).volume);

/** A number with four decimals, as most of those in a model have 32 bits and aren't exact. */
export const rounded = (number: number): number => Math.round(number * 10_000) / 10_000 + 0;

/** A color as its four parts from 0 to 255: red, green, blue, and how solid it is. */
export const partsOf = (color: number): number[] => [0, 8, 16, 24].map((bits) => (color >>> bits) & 255);

export function joined(...parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
    const bytes = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
    let at = 0;
    for (const part of parts) {
        bytes.set(part, at);
        at += part.length;
    }
    return bytes;
}

/** Numbers as bytes, the lowest first: two for each of the first list, and so on. */
export const two = (...all: number[]) => new Uint8Array(new Uint16Array(all).buffer);
export const four = (...all: number[]) => new Uint8Array(new Uint32Array(all).buffer);
export const eight = (...all: number[]) => new Uint8Array(new BigUint64Array(all.map(BigInt)).buffer);

/** Files in a ZIP, by their names there. */
export type Packed = Record<string, string | Uint8Array>;

/** A ZIP whose files aren't packed. `method` is what it says of how they are. */
export function zipped(files: Packed, method = 0): Uint8Array<ArrayBuffer> {
    let bytes = new Uint8Array(0);
    let list = new Uint8Array(0);
    for (const [name, file] of Object.entries(files)) {
        const [title, data] = [name, file].map((one) =>
            typeof one === "string" ? new TextEncoder().encode(one) : one,
        );
        // No options, how it is packed, no time and no date.
        const about = joined(two(0, method, 0, 0), four(0, data.length, data.length), two(title.length, 0));
        list = joined(list, four(0x02014b50), two(20, 20), about, two(0, 0, 0), four(0, bytes.length), title);
        bytes = joined(bytes, four(0x04034b50), two(20), about, title, data);
    }
    const count = Object.keys(files).length;
    return joined(bytes, list, four(0x06054b50), two(0, 0, count, count), four(list.length, bytes.length), two(0));
}

interface StlAbout {
    /** What stands in its first 80 bytes. */
    head?: string;
    /** How many triangles it says it has. */
    told?: number;
    /** The 16 bits behind each triangle. */
    bits?: number;
}

/** A binary STL. */
export function stlOf(triangles: readonly Triangle[], { head = "", told = triangles.length, bits = 0 }: StlAbout = {}) {
    const bytes = new Uint8Array(84 + triangles.length * 50);
    bytes.set(new TextEncoder().encode(head));
    const view = new DataView(bytes.buffer);
    view.setUint32(80, told, true);
    for (const [number, triangle] of triangles.entries()) {
        // In front of the points is where the triangle faces, which nobody reads.
        for (const [at, part] of triangle.flat().entries()) view.setFloat32(96 + number * 50 + at * 4, part, true);
        view.setUint16(132 + number * 50, bits, true);
    }
    return bytes;
}

/** Arrays one after another as the data of a glTF, and what its JSON says of where each is. */
export function viewsOf(...arrays: readonly ArrayBufferView<ArrayBuffer>[]) {
    const bufferViews: { buffer: number; byteOffset: number; byteLength: number; byteStride?: number }[] = [];
    let data = new Uint8Array(0);
    for (const { buffer, byteOffset, byteLength } of arrays) {
        bufferViews.push({ buffer: 0, byteOffset: data.length, byteLength });
        data = joined(data, new Uint8Array(buffer, byteOffset, byteLength), new Uint8Array(-byteLength & 3));
    }
    return { bufferViews, data };
}

/** A GLB with this data. Its JSON needs neither a version nor a buffer, as they are put in here. */
export function glbOf(json: object, data: Uint8Array): Uint8Array<ArrayBuffer> {
    const all = { asset: { version: "2.0" }, buffers: [{ byteLength: data.length }], ...json };
    const text = new TextEncoder().encode(JSON.stringify(all));
    const blanks = new Uint8Array(-text.length & 3).fill(0x20);
    const size = text.length + blanks.length;
    const numbers = (...all: number[]) => new Uint8Array(new Uint32Array(all).buffer);
    const head = numbers(0x46546c67, 2, 28 + size + data.length, size, 0x4e4f534a);
    return joined(head, text, blanks, numbers(data.length, 0x004e4942), data);
}

/** The picture on a page, and a way to look at its pixels. */
export function pictureOn(page: Page) {
    const blocks = page.blocks.flatMap((block) => [block, ...(block.columns ?? []).flat()]);
    const { width, height, bytes } = blocks.find(({ picture }) => picture).picture;
    const data = page.pictures.subarray(bytes[0], bytes[0] + bytes[1]);
    return { width, height, data };
}
