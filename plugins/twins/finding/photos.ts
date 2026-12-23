// Looks at pictures, and puts those that look alike into groups.

import type { Item } from "glint";
import { lookUp, note, save, type Album, type Known } from "./album.ts";
import { readEach, type Unread } from "./batch.ts";
import { eachOnce } from "./copies.ts";
import { likeness, lookOf, SIDE } from "./looks.ts";

/** The most pictures that are compared. It takes some seconds to compare each of them with all others. */
export const MOST_PHOTOS = 20_000;

/** The types that are compared. Raw photos aren't: most of them have a JPEG beside them that is there on purpose. */
export const PHOTO_TYPES = "jpg jpeg png gif webp bmp tif tiff heic heif avif".split(" ");

/** Those that can move or have pages. What else there is in the file of a phone's photo only helps to show it. */
const SEVERAL = ["gif", "webp", "tif", "tiff"];

/** How many pictures are looked at before it says so, and after how many of them they are kept. */
const TOGETHER = 24;
const SAVED = 480;

export interface Photo extends Known {
    file: Item;
}

/**
 * What is told while pictures are looked at: how many `files` there are so far, or what `photos` there are among the
 * next ones, and how many files are `done` with.
 */
export type Step = { files: number } | { photos: Photo[]; done: number };

/** Looks at the pictures among `files` that the `album` doesn't know yet. */
export async function* photosOf(files: AsyncIterable<Item>, album: Album, unread: Unread): AsyncGenerator<Step> {
    const all: Item[] = [];
    for await (const file of files) {
        all.push(file);
        if (all.length === MOST_PHOTOS) break;
        if (all.length % SAVED === 0) yield { files: all.length };
    }
    yield { files: all.length };
    const each = await withoutDoubles(all, unread);
    try {
        for (let at = 0; at < each.length; at += TOGETHER) {
            const photos: Photo[] = [];
            await readEach(each.slice(at, at + TOGETHER), unread, async (file) => {
                const known = lookUp(album, file) ?? (await lookAt(file, album));
                if (known) photos.push({ file, ...known });
            });
            yield { photos, done: Math.min(at + TOGETHER, each.length) };
            if (at % SAVED === 0) await save(album);
        }
    } finally {
        await save(album);
    }
}

/** The files, {@link eachOnce}. Only those that have the same size and date can be one and the same. */
async function withoutDoubles(files: readonly Item[], unread: Unread): Promise<Item[]> {
    const groups = Map.groupBy(files, ({ size, modified }) => `${size} ${modified.getTime()}`);
    const each: Item[] = [];
    for (const group of groups.values()) each.push(...(group.length > 1 ? await eachOnce(group, unread) : group));
    return each;
}

/** What a picture looks like. Nobody can tell that of one that moves or has several pages: others can begin like it. */
async function lookAt(file: Item, album: Album): Promise<Known | undefined> {
    const picture = file.picture();
    const { width, height, pages } = await picture.size();
    if (pages > 1 && SEVERAL.includes(file.type)) return undefined;
    const known = { width, height, look: lookOf(await picture.resize(SIDE, SIDE).pixels()) };
    note(album, file, known);
    return known;
}

/** The pictures of which others are smaller or worse versions, each with those that are like it, from the best one on. */
export function alikeAmong(photos: readonly Photo[], least: number): Photo[][] {
    const groups: Photo[][] = [];
    let left = photos.toSorted(byQuality);
    while (left.length > 1) {
        const [best] = left;
        const { alike = [], others = [] } = Object.groupBy(left, ({ look }) =>
            likeness(best.look, look, least) > 0 ? "alike" : "others",
        );
        if (alike.length > 1) groups.push(alike);
        left = others;
    }
    return groups;
}

/** Those with the most pixels first. Of two with as many, the larger file has lost less. */
function byQuality(one: Photo, other: Photo): number {
    return (
        other.width * other.height - one.width * one.height ||
        other.file.size - one.file.size ||
        // "Cat (1).jpg" is a copy of "Cat.jpg".
        one.file.path.length - other.file.path.length
    );
}
