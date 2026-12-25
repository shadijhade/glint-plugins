// The formats that models are written in, and what each has room for.

import type { Item } from "glint";
import { placed, type Frame } from "../model/placed.ts";
import type { Model } from "../model/model.ts";
import type { Pause } from "../pause.ts";
import { say } from "../words.ts";
import { isPlain, multiplied, tidied } from "./colors.ts";
import { freeName, namesOf, writePictures } from "./files.ts";
import { glbOf } from "./glb.ts";
import { mtlOf, namedMaterials, objOf } from "./obj.ts";
import { picturesOf } from "./pictures.ts";
import { plyOf } from "./ply.ts";
import { stlOf } from "./stl.ts";
import { threeMfOf } from "./threemf.ts";

export const FORMAT_TYPES = ["stl", "obj", "3mf", "glb", "ply"] as const;

export type FormatType = (typeof FORMAT_TYPES)[number];

interface Format {
    /** What its coordinates always mean. The other formats don't say it. */
    readonly frame?: Frame;
    readonly hasColors: boolean;
    /** Whether it can have several pictures. PLY has room for one, if that is on all of the model. */
    readonly hasPictures: boolean;
    /** Whether a color can lie over a picture. */
    readonly hasTints: boolean;
    readonly mostParts: number;
    /** Whether points can be in it without triangles. */
    readonly hasClouds: boolean;
    /** Writes a model beside `item`, as `stem` with the format's type. */
    write(model: Model, item: Item, stem: string, pause: Pause): Promise<Item>;
}

/** Room for everything, and for nothing but the shape. */
const ALL = { hasColors: true, hasPictures: true, hasTints: true, mostParts: Infinity, hasClouds: true };
const SHAPE = { hasColors: false, hasPictures: false, hasTints: false, mostParts: 1, hasClouds: false };

export const FORMATS: Record<FormatType, Format> = {
    stl: {
        ...SHAPE,
        write: (model, item, stem, pause) => item.beside(`${stem}.stl`).write(stlOf(model, pause)),
    },
    obj: { ...ALL, write: writeObj },
    "3mf": {
        ...ALL,
        frame: { unit: 1, up: "z" },
        hasTints: false,
        hasClouds: false,
        async write(model, item, stem, pause) {
            return item.beside(`${stem}.3mf`).write(threeMfOf(model, await picturesOf(model.materials), pause));
        },
    },
    glb: {
        ...ALL,
        frame: { unit: 1000, up: "y" },
        // Each takes a kilobyte of memory, here and in the programs that open it.
        mostParts: 50_000,
        async write(model, item, stem, pause) {
            return item.beside(`${stem}.glb`).write(glbOf(model, await picturesOf(model.materials), pause));
        },
    },
    ply: { ...ALL, hasPictures: false, hasTints: false, mostParts: 1, write: writePly },
};

export const isFormat = (type: string): type is FormatType => Object.hasOwn(FORMATS, type);

async function writeObj(model: Model, item: Item, stem: string, pause: Pause): Promise<Item> {
    const pictures = await picturesOf(model.materials);
    const hasLibrary = !isPlain(model);
    const name = await freeName(item, stem, hasLibrary ? ["obj", "mtl"] : ["obj"]);
    const names = await namesOf(pictures, item, name);
    const colored = multiplied(model, true);
    const materials = namedMaterials(colored.materials, ({ picture }) => picture && names.get(picture));
    const library = hasLibrary ? `${name}.mtl` : undefined;
    const file = await item.beside(`${name}.obj`).write(objOf(colored, materials, library, pause));
    if (library) await item.beside(library).write(mtlOf(colored, materials));
    await writePictures(pictures, names, item);
    return file;
}

async function writePly(model: Model, item: Item, stem: string, pause: Pause): Promise<Item> {
    const isOne = model.materials.length === 1;
    const pictures = isOne ? await picturesOf(model.materials) : new Map();
    const name = await freeName(item, stem, ["ply"]);
    const names = await namesOf(pictures, item, name);
    const [picture] = names.values();
    const file = await item.beside(`${name}.ply`).write(plyOf(model, picture, pause));
    await writePictures(pictures, names, item);
    return file;
}

/** Why a model can't be written in a format, or nothing when it can. */
export function whyNot({ triangles }: Model, type: FormatType): string | undefined {
    if (triangles.length > 0 || FORMATS[type].hasClouds) return undefined;
    return say("It has only points, and {format} has only room for surfaces", { format: type.toUpperCase() });
}

/** Writes a model beside `item`, as `stem` in the format `type`. Its coordinates mean what `from` says. */
export async function writeModel(
    model: Model,
    { type, from, to }: { type: FormatType; from: Frame; to: Frame },
    item: Item,
    stem: string,
    pause: Pause,
): Promise<Item> {
    const trouble = whyNot(model, type);
    if (trouble !== undefined) throw new Error(trouble);
    const { mostParts, write } = FORMATS[type];
    const parts =
        model.parts.length > mostParts ? [{ name: "", from: 0, to: model.triangles.length / 3 }] : model.parts;
    return write(tidied(placed({ ...model, parts }, from, to)), item, stem, pause);
}
