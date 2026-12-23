// Keeps what pictures look like for the next time, as it takes long to look at thousands of them.

import { store, type Item } from "glint";
import { read, written, type Look } from "./looks.ts";

/** How many pictures one value of the store has before the next one is begun, and how many values there are. */
const TOGETHER = 500;
const SHEETS = 40;

/** The key of the number of the sheet that is being filled. */
const CURRENT = "sheet";

/** What is known of a picture without looking at it again. */
export interface Known {
    width: number;
    height: number;
    look: Look;
}

/** Some of what is known, by the files as {@link keyOf} has them. */
type Sheet = Map<string, [width: number, height: number, look: string]>;

/** All that is known. Once all sheets are full, the oldest one is filled anew. They never take more than 7 MB. */
export interface Album {
    all: Sheet;
    /** The sheet that is being filled, its number, and whether the store has it as it is. */
    sheet: Sheet;
    current: number;
    isSaved: boolean;
}

export async function openAlbum(): Promise<Album> {
    const kept: object[] = await Promise.all(Array.from({ length: SHEETS }, (_, number) => store.get(nameOf(number))));
    const sheets: Sheet[] = kept.map((sheet) => new Map(Object.entries(sheet ?? {})));
    const current: number = (await store.get(CURRENT)) ?? 0;
    const sheet: Sheet = sheets[current].size < TOGETHER ? sheets[current] : new Map();
    return { all: new Map(sheets.flatMap((sheet) => [...sheet])), sheet, current, isSaved: true };
}

export function lookUp({ all }: Album, file: Item): Known | undefined {
    const known = all.get(keyOf(file));
    return known && { width: known[0], height: known[1], look: read(known[2]) };
}

export function note(album: Album, file: Item, { width, height, look }: Known): void {
    for (const sheet of [album.all, album.sheet]) sheet.set(keyOf(file), [width, height, written(look)]);
    album.isSaved = false;
}

/** Puts into the store what is new in the `album`. */
export async function save(album: Album): Promise<void> {
    if (album.isSaved) return;
    await store.set(nameOf(album.current), Object.fromEntries(album.sheet));
    album.isSaved = true;
    if (album.sheet.size < TOGETHER) return;
    album.current = (album.current + 1) % SHEETS;
    album.sheet = new Map();
    await store.set(CURRENT, album.current);
}

function nameOf(sheet: number): string {
    return `sheet ${sheet}`;
}

/** What no other file has, and neither has this one once it is changed. Paths are long, so it has a hash (FNV-1a) of that. */
function keyOf({ path, size, modified }: Item): string {
    let hash = 0x811c9dc5;
    for (let at = 0; at < path.length; at += 1) hash = Math.imul(hash ^ path.charCodeAt(at), 0x01000193);
    return [hash >>> 0, size, modified.getTime()].join(" ");
}
