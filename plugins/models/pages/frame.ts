// What the numbers in a file mean, as far as the file says it, and else what the person says or what is usual.

import { renewThumbnails, store, ui, type Content } from "glint";
import type { About, Model, Up } from "../model/model.ts";
import type { Frame } from "../model/placed.ts";
import { say } from "../words.ts";

/** Which way is up in files that don't say it, by their type, as the person has said it last. */
export type Ups = Readonly<Record<string, Up>>;

const KEY = "up";

/** Programs that write an OBJ with its y up, unless somebody has set them otherwise. Their STL has its z up. */
const Y_UP = /blender|3ds max|maya|cinema 4d|zbrush|sketchup|rhino|houdini|poser|daz/i;

/** Whether a file leaves it to the person how a model stands and how large it is. */
export const isSilent = ({ about }: Model): boolean => about.up === undefined;

/** The frame of a model from a file of this `type`. One that doesn't say its unit has the `unit` given here. */
export function frameOf({ about }: { about: Partial<About> }, type: string, ups: Ups, unit = 1): Frame {
    const usual = type === "obj" && Y_UP.test(about.madeWith ?? "") ? "y" : "z";
    return { unit: about.unit ?? unit, up: about.up ?? ups[type] ?? usual };
}

export const keptUps = async (): Promise<Ups> => (await store.get(KEY)) ?? {};

/** Keeps what the person has said now. The thumbnails go by it too. */
export async function keepUps(ups: Ups): Promise<void> {
    await store.set(KEY, ups);
    await renewThumbnails();
}

export function upField(label: string, up: Up, change: (up: Up) => unknown): Content {
    const ways = [
        { value: "z", label: "Z" },
        { value: "y", label: "Y" },
    ] as const;
    return ui.choice(label, up, ways, { change });
}

/** The field for a unit. Its value is how many millimeters that has. */
export function unitField(label: string, unit: number, change: (unit: number) => unknown): Content {
    const units = [
        { value: 1, label: say("mm") },
        { value: 10, label: say("cm") },
        { value: 1000, label: say("m") },
        { value: 25.4, label: say("in") },
    ];
    return ui.choice(label, unit, units, { change });
}
