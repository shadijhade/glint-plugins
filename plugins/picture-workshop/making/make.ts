// Makes one picture by the settings of "Resize and convert".

import type { Item, Seen } from "glint";
import { say } from "../words.ts";
import { canBeSeenThrough, formatFor, type Format } from "./formats.ts";
import { follow, type Followed, type Recipe, type Size } from "./recipe.ts";

/** The most pixels that a picture can have in Glint. */
const MOST_PIXELS = 200 << 20;

/** The most bytes of a new file that are sent to Glint only to be looked at. */
const MOST_SHOWN = 24 << 20;

export interface Made extends Followed {
    /** How large the picture was, and how many there are in its file. */
    was: Size & { pages: number };
    format: Format;
    /** The new file. */
    bytes: Uint8Array<ArrayBuffer>;
}

export async function make(item: Item, recipe: Recipe): Promise<Made> {
    const picture = item.picture();
    const was = await picture.size();
    const format = formatFor(item.type, recipe.format);
    const followed = follow(picture, was, recipe, format.isSolid && canBeSeenThrough(item.type));
    if (followed.size.width * followed.size.height > MOST_PIXELS) throw new Error(say("It can't be that large"));
    const bytes = await followed.after.encode(format.as, { quality: recipe.quality });
    return { ...followed, was, format, bytes };
}

/** What shows the new picture: its file, with all that the quality did to it, where Glint can show that. */
export function seen({ after, format, bytes }: Made): Seen {
    return format.isShown && bytes.length <= MOST_SHOWN ? bytes : after;
}
