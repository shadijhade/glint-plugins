// The columns in the list of files. A photo is read once for all of them.

import type { Item } from "glint";
import { coordinates } from "./photo/place.ts";
import { summaryOf, type Summary } from "./photo/summary.ts";
import { dateOf } from "./photo/when.ts";
import { sizeText } from "./words.ts";

/** What was read. Glint has the same `Item` for all columns, and lets it go once nobody looks at it any more. */
const read = new WeakMap<Item, Promise<Summary | undefined>>();

/** Makes a column of what `from` has of the main facts. A photo that is only online isn't downloaded for that. */
const column =
    <Of>(from: (summary: Summary) => Of) =>
    async (item: Item): Promise<Of | undefined> => {
        if (item.isOnline) return undefined;
        const reading = read.get(item) ?? summaryOf(item, true);
        read.set(item, reading);
        const summary = await reading;
        return summary && from(summary);
    };

export const columns = {
    taken: column(({ taken }) => (taken === undefined ? undefined : dateOf(taken))),
    camera: column(({ camera }) => camera),
    lens: column(({ lens }) => lens),
    exposure: column(({ exposure }) => exposure),
    pixels: column(({ size }) => size && sizeText(size)),
    place: column(({ place }) => place && coordinates(place, 4)),
};
