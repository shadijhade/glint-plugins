// Finds what a model names that lies beside it: its materials, its pictures and its data.

import { itemAt, Refused, type Item, type Place } from "glint";
import type { Texture } from "../model/model.ts";
import { say } from "../words.ts";

/** The models that are read by themselves. */
const alone = new WeakSet<Item>();

/** The same `item`, but nothing is looked for beside it. For all models in a folder that would take too long. */
export function byItself(item: Item): Item {
    alone.add(item);
    return item;
}

/**
 * The file that `item` calls `name`, or `null`. The name can be a path. One on another PC, or further away than in a
 * folder beside the model, is looked for where the model is.
 */
export async function besideOf(item: Item, name: string): Promise<Item | null> {
    if (alone.has(item)) return null;
    const steps = name.split(/[\\/]+/).filter((step) => step !== "" && step !== ".");
    const file = steps.at(-1);
    if (file === undefined || /[:*?"<>|]/.test(file)) return null;
    const isNear = steps.length === 2 && !name.startsWith("/") && !/^\.\.$|:/.test(steps[0]);
    const near = isNear ? await allowedAt(item.beside(steps.join("\\"))) : null;
    return near ?? allowedAt(item.beside(file));
}

/** What there is at a `place`. One that the plugin may not look at is as good as empty. */
async function allowedAt(place: Place): Promise<Item | null> {
    try {
        return await itemAt(place);
    } catch (error) {
        if (!(error instanceof Refused)) throw error;
        return null;
    }
}

/** The picture that `item` calls `name`. When it isn't there, its name goes into `missing`. */
export async function pictureBeside(
    item: Item,
    name: string,
    beyond: Texture["beyond"],
    missing: Set<string>,
): Promise<Texture | undefined> {
    const file = await besideOf(item, name);
    if (file) return { name: file.name, beside: file.within(item.parent), bytes: await file.bytes(), beyond };
    missing.add(name);
    return undefined;
}

/** What is said of a model with pictures of other things than its colors. */
export const morePictures = (): string => say("Its pictures for bumps, gloss and glow stay behind");

/** What is said of the pictures that are `missing`: one sentence, as a model can name hundreds of them. */
export function notesOn(missing: ReadonlySet<string>): string[] {
    const [name] = missing;
    return name === undefined ? [] : [say("{n} pictures aren't there, such as “{name}”", { n: missing.size, name })];
}
