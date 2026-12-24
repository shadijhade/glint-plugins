// A model that is on a page: read, ready to be drawn, and in one of several looks.

import { isForPerson, ui, type Call, type Content, type Item } from "glint";
import { coatOf, partsCoat, SHAPE, type Coat } from "../draw/coats.ts";
import { Drawing } from "../draw/drawing.ts";
import { texelsOf } from "../draw/textures.ts";
import { inMemory } from "../memory.ts";
import type { Model } from "../model/model.ts";
import type { Pause } from "../pause.ts";
import { readModel } from "../read/open.ts";
import { say } from "../words.ts";
import { isPlain } from "../write/colors.ts";

export interface Opened {
    readonly item: Item;
    readonly model: Model;
    readonly drawing: Drawing;
    /** Its own colors, materials and pictures. */
    readonly own: Coat;
}

/** How a model is looked at: as it is, with the edges of its triangles, without colors, or with one for each part. */
export type Look = "own" | "edges" | "shape" | "parts";

export function opened(item: Item, pause: Pause): Promise<Opened> {
    return inMemory(async () => {
        const read = await readModel(item, pause);
        const texels = await texelsOf(read.materials);
        const lost = new Set(read.materials.flatMap(({ picture }) => picture ?? [])).size - texels.size;
        const notes = [
            ...read.about.notes,
            ...(lost > 0 ? [say("{n} pictures on it can't be read", { n: lost })] : []),
        ];
        const model = { ...read, about: { ...read.about, notes } };
        return { item, model, drawing: new Drawing(model), own: coatOf(model, texels) };
    });
}

/** Which of several files is looked at, and what is seen of it. */
export interface Sight {
    looked: Item;
    shown?: Opened;
    /** Why nothing can be seen of it. */
    trouble?: string;
    /** Whether it is still read. */
    isBusy: boolean;
}

/** Looks at another `item`. The last model goes before the next one comes, as both may be large. */
export async function lookAt(sight: Sight, item: Item, call: Call): Promise<void> {
    sight.looked = item;
    sight.shown = sight.trouble = undefined;
    sight.isBusy = true;
    call.show();
    try {
        sight.shown = await opened(item, (done, of) => call.progress(done, of, item.name));
    } catch (error) {
        if (!isForPerson(error)) throw error;
        sight.trouble = error.message;
    } finally {
        sight.isBusy = false;
    }
}

/** So many choices a field can have. */
const MOST_CHOICES = 1000;

/** The field for the file that is looked at, and what stands there when nothing can be seen of it. */
export function sightField(sight: Sight, call: Call): Content {
    const { looked, shown, trouble, isBusy } = sight;
    const files = call.items.slice(0, MOST_CHOICES).map(({ path, name }) => ({ value: path, label: name }));
    const choose = (path: string) => lookAt(sight, call.items.find((item) => item.path === path) ?? looked, call);
    return [
        files.length > 1 && ui.choice(say("Model"), looked.path, files, { change: choose }),
        trouble !== undefined && ui.note(trouble, "bad"),
        // The person has stopped it while it was read.
        !shown && !trouble && !isBusy && ui.button(say("Show it"), () => lookAt(sight, looked, call)),
    ];
}

/** What isn't there of a model, or can't be shown. */
export const notesIn = ({ about: { broken, notes } }: Model): Content => [
    broken > 0 && ui.note(say("{n} broken triangles are left out", { n: broken }), "warn"),
    notes.map((note) => ui.note(note)),
];

/** Whether a model looks different in a `look` than as it is. A cloud of points has only one. */
function hasLook(model: Model, look: Look): boolean {
    if (look === "own") return true;
    if (model.triangles.length === 0) return false;
    if (look === "parts") return model.parts.length > 1;
    return look === "edges" || !isPlain(model);
}

/** The colors for the parts of each model, once somebody has looked at those. */
const partsCoats = new WeakMap<Model, Coat>();

/** What a model wears in a `look`. */
export function dressed({ model, own }: Opened, look: Look): { coat: Coat; hasEdges: boolean } {
    if (!hasLook(model, look) || look === "own" || look === "edges") return { coat: own, hasEdges: look === "edges" };
    if (look === "shape") return { coat: SHAPE, hasEdges: false };
    const coat = partsCoats.get(model) ?? partsCoat(model);
    partsCoats.set(model, coat);
    return { coat, hasEdges: false };
}

/** The field for the look, with those that make a difference. */
export function lookField({ model }: Opened, look: Look, change: (look: Look) => unknown): Content {
    const all: { value: Look; label: string }[] = [
        { value: "own", label: say("As it is") },
        { value: "edges", label: say("Edges") },
        { value: "shape", label: say("Shape") },
        { value: "parts", label: say("Parts") },
    ];
    const looks = all.filter(({ value }) => hasLook(model, value));
    return looks.length > 1 && ui.choice(say("Show"), hasLook(model, look) ? look : "own", looks, { change });
}
