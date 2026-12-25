// OBJ: points, polygons between them, and the names of materials, line by line.

import type { Item } from "glint";
import { Builder } from "../model/builder.ts";
import { Cloud } from "../model/cloud.ts";
import { colorOf, madeSolid, packedColor } from "../model/colors.ts";
import { moreFloats, moreNumbers } from "../model/growing.ts";
import { PLAIN, type Floats, type Model, type Numbers, type Up } from "../model/model.ts";
import { packedNormal } from "../model/normals.ts";
import { NOWHERE } from "../model/points.ts";
import { cutPolygon } from "../model/polygon.ts";
import type { Pause } from "../pause.ts";
import { say } from "../words.ts";
import { besideOf, morePictures, notesOn } from "./beside.ts";
import { programIn } from "./made-with.ts";
import { readMaterials, type ObjMaterial } from "./mtl.ts";
import { linesOf, textOf, Words } from "./text.ts";

const [HASH, SLASH] = [35, 47];
const [SMALL_F, SMALL_G, SMALL_M, SMALL_N, SMALL_O, SMALL_T, SMALL_U, SMALL_V] = [
    102, 103, 109, 110, 111, 116, 117, 118,
];
const [BLANK, TAB, LINE_END] = [32, 9, 10];

const BLACK = packedColor(0, 0, 0);

/** The units that can stand in a comment, in millimeters. */
export const UNITS: Record<string, number> = {
    millimeters: 1,
    centimeters: 10,
    meters: 1000,
    inches: 25.4,
    feet: 304.8,
};

export async function readObj(item: Item, pause: Pause): Promise<Model> {
    const head = await item.bytes(0, 1 << 12);
    // Compilers call the parts of a program so too, and those have bytes in them that no text has.
    if (head.includes(0)) {
        throw new Error(say("It comes from a compiler and has a part of a program in it, not a 3D model"));
    }
    const reader = new ObjReader(item);
    for await (const lines of linesOf(item, pause)) await reader.read(new Words(lines));
    return reader.finish(textOf(head));
}

class ObjReader {
    readonly #item: Item;
    readonly #builder = new Builder();
    /** For each point of the file its number in the model, as the file can have the same one several times. */
    #points: Numbers = new Uint32Array(1 << 10);
    #pointCount = 0;
    #colors?: Numbers;
    /** What the brightest color has of red, green and blue. Most files count to 1, and some to 255. */
    #fullColor = 1;
    #uvs: Floats = new Float32Array(2 << 10);
    #uvCount = 0;
    #normals: Numbers = new Uint32Array(1 << 10);
    #normalCount = 0;
    /** The corners of the polygon that is read: the numbers that the file has for its points, and so on. */
    readonly #corners: number[] = [];
    readonly #cornerUvs: number[] = [];
    readonly #cornerNormals: number[] = [];
    readonly #ring: number[] = [];
    /** The names of the files with materials that have been read. Some programs name theirs again for each object. */
    readonly #libraries = new Set<string>();
    /** The first of them that isn't there, and all pictures that aren't. */
    #missingLibrary?: string;
    readonly #missingPictures = new Set<string>();
    readonly #materials = new Map<string, ObjMaterial>();
    #material?: ObjMaterial;
    #hasObjects = false;

    constructor(item: Item) {
        this.#item = item;
    }

    async read(words: Words): Promise<void> {
        const { bytes } = words;
        for (; !words.isAtEnd; words.nextLine()) {
            const first = words.next();
            const second = bytes[words.at + 1];
            if (first === LINE_END || first === HASH) continue;
            const isAlone = second === BLANK || second === TAB;
            if (first === SMALL_V && isAlone) this.#addPoint(words.after(1));
            else if (first === SMALL_V && second === SMALL_T) this.#addUv(words.after(2));
            else if (first === SMALL_V && second === SMALL_N) this.#addNormal(words.after(2));
            else if (first === SMALL_F && isAlone) this.#addPolygon(words.after(1));
            else if (first === SMALL_O && isAlone) this.#beginPart(words.after(1).rest(), true);
            else if (first === SMALL_G && isAlone) this.#beginPart(words.after(1).rest(), false);
            else if (first === SMALL_U && words.word() === "usemtl") this.#use(words.rest());
            else if (first === SMALL_M && words.word() === "mtllib") await this.#readLibrary(words.rest());
        }
    }

    #addPoint(words: Words): void {
        const at = this.#pointCount;
        this.#points = moreNumbers(this.#points, at + 1);
        this.#points[at] = this.#builder.point(words.number(), words.number(), words.number());
        this.#pointCount += 1;
        if (words.next() === LINE_END) return;
        const [red, green, blue] = [words.number(), words.number(), words.number()];
        if (Number.isNaN(blue)) return;
        if (this.#fullColor === 1 && Math.max(red, green, blue) >= 2) {
            this.#fullColor = 255;
            // None of the points before had more than 1 of anything, so they are as good as black.
            this.#colors = this.#colors?.map((color) => color && BLACK);
        }
        const full = this.#fullColor;
        this.#colors = moreNumbers(this.#colors ?? new Uint32Array(1 << 10), at + 1);
        this.#colors[at] = colorOf(red / full, green / full, blue / full);
    }

    #addUv(words: Words): void {
        const at = this.#uvCount * 2;
        this.#uvs = moreFloats(this.#uvs, at + 2);
        // The second number can be left out.
        this.#uvs[at] = words.number() || 0;
        this.#uvs[at + 1] = words.number() || 0;
        this.#uvCount += 1;
    }

    #addNormal(words: Words): void {
        this.#normals = moreNumbers(this.#normals, this.#normalCount + 1);
        this.#normals[this.#normalCount] = packedNormal(words.number(), words.number(), words.number());
        this.#normalCount += 1;
    }

    /** Reads a polygon: corners such as 5, 5/2, 5/2/7 or 5//7. One can also end with a slash. */
    #addPolygon(words: Words): void {
        const { bytes } = words;
        const isNumberHere = () => bytes[words.at] > BLANK && bytes[words.at] !== SLASH;
        let count = 0;
        for (let next = words.next(); next !== LINE_END && next !== HASH; next = words.next(), count += 1) {
            this.#corners[count] = indexOf(words.number(), this.#pointCount);
            this.#cornerUvs[count] = this.#cornerNormals[count] = NOWHERE;
            if (bytes[words.at] !== SLASH) continue;
            words.at += 1;
            if (isNumberHere()) this.#cornerUvs[count] = indexOf(words.number(), this.#uvCount);
            if (bytes[words.at] !== SLASH) continue;
            words.at += 1;
            if (isNumberHere()) this.#cornerNormals[count] = indexOf(words.number(), this.#normalCount);
        }
        const builder = this.#builder;
        const known = builder.points.count;
        this.#ring.length = count;
        let isWhole = count >= 3;
        for (let corner = 0; corner < count; corner += 1) {
            const at = this.#corners[corner];
            this.#ring[corner] = at < this.#pointCount ? this.#points[at] : NOWHERE;
            isWhole &&= this.#ring[corner] < known;
        }
        if (!isWhole) {
            builder.broken += 1;
            return;
        }
        const cut = cutPolygon(this.#ring, builder.points.places);
        for (let at = 0; at < cut.length; at += 3) this.#addTriangle(cut[at], cut[at + 1], cut[at + 2]);
    }

    #addTriangle(a: number, b: number, c: number): void {
        const builder = this.#builder;
        const [corners, uvs, normals] = [this.#corners, this.#cornerUvs, this.#cornerNormals];
        builder.add(this.#ring[a], this.#ring[b], this.#ring[c]);
        if (Math.min(normals[a], normals[b], normals[c]) !== NOWHERE) {
            builder.normal(this.#normals[normals[a]], this.#normals[normals[b]], this.#normals[normals[c]]);
        }
        const [colors, material] = [this.#colors, this.#material];
        const isOnPicture = Math.max(uvs[a], uvs[b], uvs[c]) !== NOWHERE;
        if (!material?.picture || !isOnPicture) {
            if (!colors) return;
            // How solid it is there, only the material says.
            const colorAt = (corner: number) => madeSolid(colors[corners[corner]], material?.solid ?? 1);
            builder.color(colorAt(a), colorAt(b), colorAt(c));
            return;
        }
        // The points of a scan have the colors of its picture too, and both together would be too dark.
        for (const [corner, from] of [a, b, c].entries()) {
            const at = uvs[from] * 2;
            // In an OBJ a picture begins at its lower edge.
            builder.uv(
                corner,
                this.#uvs[at] * material.scale[0] + material.move[0],
                1 - (this.#uvs[at + 1] * material.scale[1] + material.move[1]),
            );
        }
    }

    /** Groups are parts too, as long as there are no objects. */
    #beginPart(name: string, isObject: boolean): void {
        if (this.#hasObjects && !isObject) return;
        this.#builder.beginPart(name);
        if (!isObject) return;
        // Two objects stay two where they touch.
        this.#builder.points.beginPart();
        this.#hasObjects = true;
    }

    #use(name: string): void {
        const material = this.#materials.get(name) ?? { ...PLAIN, name, scale: [1, 1], move: [0, 0] };
        this.#materials.set(name, material);
        this.#material = material;
        this.#builder.use(material);
    }

    /** Reads the materials that are named here. A name can have blanks in it, and there can be several names. */
    async #readLibrary(name: string): Promise<void> {
        if (this.#libraries.has(name)) return;
        this.#libraries.add(name);
        const whole = await besideOf(this.#item, name);
        const files = whole ? [whole] : await Promise.all(name.split(/\s+/).map((name) => besideOf(this.#item, name)));
        for (const file of files) {
            const materials = file ? await readMaterials(file, this.#item, this.#missingPictures) : [];
            for (const material of materials) this.#materials.set(material.name, material);
        }
        if (!files.some(Boolean)) this.#missingLibrary ??= name;
    }

    finish(head: string): Model {
        const comments = Array.from(head.matchAll(/^#+(.*)/gm), ([, comment]) => comment);
        const hasMore = [...this.#materials.values()].some(({ hasMore }) => hasMore);
        const unread = hasMore ? [morePictures()] : [];
        const about = { madeWith: programIn(comments), unit: unitIn(head), up: upIn(head), unread };
        const hasOnlyPoints = this.#pointCount > 0 && this.#builder.count === 0;
        return hasOnlyPoints ? this.#cloud().finish(about) : this.#builder.finish({ ...about, notes: this.#notes() });
    }

    #notes(): string[] {
        const [name, ofPictures] = [this.#missingLibrary, notesOn(this.#missingPictures)];
        if (name === undefined) return ofPictures;
        return [say("Its colors aren't there, as “{name}” is missing", { name }), ...ofPictures];
    }

    #cloud(): Cloud {
        const cloud = new Cloud(this.#pointCount);
        for (let at = 0; at < this.#pointCount; at += 1) {
            cloud.add(...this.#builder.placeOf(this.#points[at]), this.#colors?.[at] ?? 0, 0);
        }
        return cloud;
    }
}

/** Which way is up, if a comment says so. Only this plugin writes one, where it isn't z. */
const upIn = (head: string): Up | undefined => (/^# Up axis: Y\b/m.test(head) ? "y" : undefined);

/** How many millimeters the unit has that a comment names. Only SketchUp and Maya write one, and this plugin. */
function unitIn(head: string): number | undefined {
    const [, unit] = /^# ?(?:File units = |This file uses )(\w+)/m.exec(head) ?? [];
    return UNITS[unit];
}

/** Where a number of a face leads. It counts from 1 on, or backwards from the last one. */
function indexOf(number: number, count: number): number {
    if (number > 0) return number <= count ? number - 1 : NOWHERE;
    return number < 0 && number >= -count ? count + number : NOWHERE;
}
