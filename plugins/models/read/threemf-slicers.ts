// What slicers keep in a 3MF beside the model: the filament of each part, and which parts aren't printed but only say
// where to print in another way. Bambu Studio, OrcaSlicer and PrusaSlicer do it nearly alike.

import type { Item } from "glint";
import { MOST_OBJECTS, tooLarge } from "../memory.ts";
import { tagsIn, type Tags } from "./xml.ts";
import { unpacked, unpackedParts, type Entry } from "./zip.ts";

export interface Slicer {
    /** The colors of the filaments, such as "#FF8000". The first one has the number 1. */
    readonly filaments: readonly string[];
    /** The parts of the objects on the plate, by the number of the object. */
    readonly objects: ReadonlyMap<number, readonly SlicerPart[]>;
}

export interface SlicerPart {
    /** The object that it is in the files of Bambu Studio. */
    readonly id: number;
    /** The triangles that it has in those of PrusaSlicer, where an object is all in one piece. */
    readonly from: number;
    readonly to: number;
    name: string;
    filament: number;
    isPrinted: boolean;
}

/** Where they keep it: the parts, and the filaments. */
const PARTS = ["metadata/model_settings.config", "metadata/slic3r_pe_model.config"];
const FILAMENTS = ["metadata/project_settings.config", "metadata/slic3r_pe.config"];

export async function readSlicer(item: Item, entries: ReadonlyMap<string, Entry>): Promise<Slicer> {
    const [parts, filaments] = [PARTS, FILAMENTS].map((names) =>
        names.map((name) => entries.get(name)).find((entry) => entry !== undefined),
    );
    const objects = new Map<number, SlicerPart[]>();
    if (parts) {
        const reader = new PartsReader(objects);
        for await (const tags of tagsIn(unpackedParts(item, parts))) while (tags.next()) reader.take(tags);
    }
    const settings = filaments ? new TextDecoder().decode(await unpacked(item, filaments)) : "";
    return { filaments: colorsIn(settings), objects };
}

class PartsReader {
    readonly #objects: Map<number, SlicerPart[]>;
    #parts: SlicerPart[] = [];
    /** The filament of an object, for the parts that don't have one of their own. */
    #filament = 1;
    /** How many objects and parts there are so far. */
    #count = 0;

    constructor(objects: Map<number, SlicerPart[]>) {
        this.#objects = objects;
    }

    take(tags: Tags): void {
        if (tags.isEnd) return;
        if (tags.is("object") || tags.is("part") || tags.is("volume")) this.#count += 1;
        if (this.#count > MOST_OBJECTS) throw tooLarge();
        if (tags.is("object")) {
            this.#parts = [];
            this.#filament = 1;
            this.#objects.set(tags.number("id"), this.#parts);
        } else if (tags.is("part") || tags.is("volume")) {
            const kind = tags.text("subtype") ?? "normal_part";
            this.#parts.push({
                id: tags.number("id"),
                from: tags.number("firstid"),
                to: tags.number("lastid") + 1,
                name: "",
                filament: this.#filament,
                isPrinted: kind === "normal_part",
            });
        } else if (tags.is("metadata")) this.#change(tags.text("key"), tags.text("value") ?? "");
    }

    #change(key: string | undefined, value: string): void {
        const part = this.#parts.at(-1);
        // A part with 0 has the filament of its object.
        const filament = key === "extruder" ? Number(value) : 0;
        if (filament > 0 && !part) this.#filament = filament;
        if (!part) return;
        if (filament > 0) part.filament = filament;
        if (key === "name") part.name = value;
        if (key === "volume_type") part.isPrinted = value === "ModelPart";
    }
}

/** The most letters of a list of colors that are looked at. A thousand filaments have fewer. */
const MOST_LETTERS = 1 << 16;

/**
 * The colors of the filaments in the settings, which are JSON from one slicer and lines from the other. The colors that
 * new filaments get can stand before them, under a longer name.
 */
function colorsIn(settings: string): string[] {
    const [, list] = /(?<![a-z_])filament_colou?r"?\s*[:=]\s*(\[[^\]]*|.*)/.exec(settings) ?? [];
    return list?.slice(0, MOST_LETTERS).match(/#[\da-f]{6}/gi) ?? [];
}

/**
 * The filament that most of a triangle is painted with, or 0. From its end on, each digit of the `code` is a triangle
 * that is all of one color, or one that is cut into up to four others, which come next.
 */
export function paintedWith(code: string): number {
    const shares = new Map<number, number>();
    let at = code.length;
    const digit = () => Number.parseInt(code[(at -= 1)] ?? "0", 16);
    const read = (share: number) => {
        const triangle = digit();
        const cuts = triangle & 3;
        for (let part = 0; cuts > 0 && part <= cuts; part += 1) read(share / (cuts + 1));
        if (cuts > 0) return;
        const filament = triangle === 12 ? digit() + 3 : triangle >> 2;
        shares.set(filament, (shares.get(filament) ?? 0) + share);
    };
    read(1);
    const [[most]] = [...shares].sort(([, one], [, other]) => other - one);
    return most;
}
