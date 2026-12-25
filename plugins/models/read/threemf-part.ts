// Reads one .model of a 3MF: its objects, how they look, and where they stand.

import type { Item } from "glint";
import { MOST_OBJECTS, tooLarge } from "../memory.ts";
import { moreFloats, moreNumbers } from "../model/growing.ts";
import { AS_IT_IS, type Matrix } from "../model/matrix.ts";
import type { Floats, Numbers } from "../model/model.ts";
import { NOWHERE } from "../model/points.ts";
import type { Pause } from "../pause.ts";
import { Looks } from "./threemf-looks.ts";
import { paintedWith } from "./threemf-slicers.ts";
import { tagsIn, type Tags } from "./xml.ts";
import { unpackedParts, type Entry } from "./zip.ts";

export interface ModelPart {
    /** How many millimeters its unit has. */
    readonly unit: number;
    /** The points of all objects, one object after another. */
    readonly points: Floats;
    /** The triangles in the same way. Each object counts its own points. */
    readonly triangles: Numbers;
    /** For each triangle a group of looks, and which one of it each of its corners has. */
    readonly looksOf?: Numbers;
    /** For each triangle the filament that a slicer has painted it with, or 0. */
    readonly filaments?: Numbers;
    readonly objects: ReadonlyMap<number, ModelObject>;
    /** What stands on the plate. */
    readonly plate: readonly Use[];
    readonly looks: Looks;
    /** What it says of itself, such as its Title. */
    readonly about: ReadonlyMap<string, string>;
}

/** An object has either triangles or other objects in it. */
export interface ModelObject {
    readonly name: string;
    /** Which of all points and triangles are its own. */
    readonly points: Range;
    readonly triangles: Range;
    readonly parts: readonly Use[];
}

interface Range {
    readonly from: number;
    to: number;
}

/** An object while it is read, with the group of looks and the look that its triangles have unless they say another. */
interface NewObject extends ModelObject {
    readonly id: number;
    readonly parts: Use[];
    readonly group: number;
    readonly look: number;
}

/** An object that is used, and where it stands. It can be in another .model, at `path`. */
export interface Use {
    readonly id: number;
    readonly path?: string;
    readonly matrix: Matrix;
}

const UNITS: Record<string, number> = {
    micron: 0.001,
    millimeter: 1,
    centimeter: 10,
    inch: 25.4,
    foot: 304.8,
    meter: 1000,
};

export async function readPart(item: Item, entry: Entry, pause: Pause): Promise<ModelPart> {
    const reader = new PartReader();
    for await (const tags of tagsIn(unpackedParts(item, entry, pause))) while (tags.next()) reader.take(tags);
    return reader;
}

class PartReader implements ModelPart {
    unit = 1;
    points = new Float32Array(3 << 10);
    triangles = new Uint32Array(3 << 10);
    looksOf?: Numbers;
    filaments?: Numbers;
    readonly objects = new Map<number, ModelObject>();
    readonly plate: Use[] = [];
    readonly looks = new Looks();
    readonly about = new Map<string, string>();
    /** How many objects there are so far, counted again where one is used. */
    #count = 0;
    #object: NewObject = { id: 0, name: "", points: emptyAt(0), triangles: emptyAt(0), parts: [], group: 0, look: 0 };
    /** What the text says that comes now. */
    #topic = "";

    take(tags: Tags): void {
        if (tags.is("triangle")) this.#addTriangle(tags);
        else if (tags.is("vertex")) this.#addPoint(tags);
        else if (tags.isEnd) this.#leave(tags);
        else this.#enter(tags);
    }

    #addPoint(tags: Tags): void {
        const { points } = this.#object;
        const at = points.to * 3;
        this.points = moreFloats(this.points, at + 3);
        this.points[at] = tags.number("x");
        this.points[at + 1] = tags.number("y");
        this.points[at + 2] = tags.number("z");
        points.to += 1;
    }

    #addTriangle(tags: Tags): void {
        const { triangles, group, look } = this.#object;
        const at = triangles.to * 3;
        this.triangles = moreNumbers(this.triangles, at + 3);
        this.triangles[at] = pointIn(tags, "v1");
        this.triangles[at + 1] = pointIn(tags, "v2");
        this.triangles[at + 2] = pointIn(tags, "v3");
        const own = tags.number("p1");
        if (group !== 0 || !Number.isNaN(own)) {
            const first = orElse(own, look);
            const place = triangles.to * 4;
            this.looksOf = moreNumbers(this.looksOf ?? new Uint32Array(4 << 10), place + 4);
            this.looksOf[place] = orElse(tags.number("pid"), group);
            this.looksOf[place + 1] = first;
            this.looksOf[place + 2] = orElse(tags.number("p2"), first);
            this.looksOf[place + 3] = orElse(tags.number("p3"), first);
        }
        const painted = tags.text("paint_color") ?? tags.text("mmu_segmentation");
        if (painted !== undefined) {
            this.filaments = moreNumbers(this.filaments ?? new Uint32Array(1 << 10), triangles.to + 1);
            this.filaments[triangles.to] = paintedWith(painted);
        }
        triangles.to += 1;
    }

    #enter(tags: Tags): void {
        if (tags.is("object") || tags.is("component") || tags.is("item")) this.#count += 1;
        if (this.#count + this.looks.count + this.about.size > MOST_OBJECTS) throw tooLarge();
        if (tags.is("model")) this.unit = UNITS[tags.text("unit") ?? "millimeter"] ?? 1;
        else if (tags.is("item")) this.plate.push(useIn(tags));
        else if (tags.is("component")) this.#object.parts.push(useIn(tags));
        else if (tags.is("metadata")) this.#topic = tags.text("name") ?? "";
        else if (tags.is("object")) this.#object = objectIn(tags, this.#object);
        else this.looks.take(tags);
    }

    #leave(tags: Tags): void {
        if (tags.is("metadata")) this.about.set(this.#topic, tags.textBefore());
        if (tags.is("object")) this.objects.set(this.#object.id, this.#object);
    }
}

/** The object that begins with a tag. Its points and triangles come behind those of the `last` one. */
const objectIn = (tags: Tags, last: NewObject): NewObject => ({
    id: tags.number("id"),
    name: tags.text("name") ?? "",
    points: emptyAt(last.points.to),
    triangles: emptyAt(last.triangles.to),
    parts: [],
    group: orElse(tags.number("pid"), 0),
    look: orElse(tags.number("pindex"), 0),
});

/** What begins at `place`, and has nothing in it yet. */
const emptyAt = (place: number): Range => ({ from: place, to: place });

const orElse = (number: number, other: number): number => (Number.isNaN(number) ? other : number);

/** The point that a triangle names. Among whole numbers, what is no number would be the first point. */
function pointIn(tags: Tags, name: string): number {
    const number = tags.number(name);
    return number >= 0 && number < NOWHERE ? number : NOWHERE;
}

function useIn(tags: Tags): Use {
    const numbers = tags.text("transform")?.trim().split(/\s+/).map(Number) ?? [];
    const isMatrix = numbers.length === 12 && numbers.every(Number.isFinite);
    return { id: tags.number("objectid"), path: tags.text("path"), matrix: isMatrix ? numbers : AS_IT_IS };
}
