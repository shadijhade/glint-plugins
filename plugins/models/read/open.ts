// Reads a model, whatever format it has.

import type { Item } from "glint";
import { isOutOfMemory } from "../memory.ts";
import type { Model } from "../model/model.ts";
import type { Pause } from "../pause.ts";
import { say } from "../words.ts";
import { readGltf } from "./gltf.ts";
import { readObj } from "./obj.ts";
import { readPly } from "./ply.ts";
import { readStl } from "./stl.ts";
import { readThreeMf } from "./threemf.ts";

/** The formats, by what the names of their files end in. */
const READERS: Record<string, (item: Item, pause: Pause) => Promise<Model>> = {
    stl: readStl,
    obj: readObj,
    "3mf": readThreeMf,
    glb: readGltf,
    gltf: readGltf,
    ply: readPly,
};

export const readModel = (item: Item, pause: Pause): Promise<Model> =>
    reading(item, () => READERS[item.type](item, pause));

/** Gives what `read` finds in `item`. A broken file leads it beyond the end of the data, or to a text that is none. */
export async function reading<Of>(item: Item, read: () => Promise<Of>): Promise<Of> {
    if (item.size === 0) throw new Error(say("It is empty"));
    try {
        return await read();
    } catch (error) {
        if (isOutOfMemory(error) || !(error instanceof RangeError || error instanceof SyntaxError)) throw error;
        throw new Error(say("It is broken and can't be read"));
    }
}
