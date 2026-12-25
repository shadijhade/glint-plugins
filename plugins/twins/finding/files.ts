// The files below some folders.

import { find, type Item } from "glint";
import { say } from "../words.ts";
import type { Unread } from "./batch.ts";

/** Which files are looked at. */
export interface Filter {
    /** As in {@link Item.type}. Without them, all are. */
    types?: readonly string[];
    /** The least bytes that a file has. */
    least: number;
    /** The names of folders in which nothing is looked for. */
    skip: readonly string[];
}

/**
 * The files below `folders` that lie {@link apart}, without links: what they lead to is somewhere else. Folders that
 * can't be read go into `unread`.
 */
export async function* filesBelow(
    folders: readonly Item[],
    { types, least, skip }: Filter,
    unread: Unread,
): AsyncGenerator<Item> {
    const missed = (folder: Item) => void unread.add(folder);
    for (const folder of folders) {
        for await (const item of find(folder, { types, skip, missed })) {
            if (!item.isFolder && !item.isLink && item.size >= least) yield item;
        }
    }
}

/** The folders without those that lie in another one, so that no file is looked at twice. A link can lead anywhere. */
export function apart(folders: readonly Item[]): Item[] {
    const link = folders.length > 1 && folders.find(({ isLink }) => isLink);
    if (link) throw new Error(say("“{name}” only leads to another folder. Choose that one instead", { name: link }));
    return folders.filter((folder) => !folders.some((other) => isIn(folder.path, other.path)));
}

/** Whether `path` is somewhere below the `folder`. */
export function isIn(path: string, folder: string): boolean {
    const top = folder.endsWith("\\") ? folder : `${folder}\\`;
    return path.length > top.length && path.toLowerCase().startsWith(top.toLowerCase());
}

/** Whether a path is one of the `paths`, is somewhere below one of them or has one of them below it. */
export function touching(paths: readonly string[]): (path: string) => boolean {
    const own = new Set(paths);
    const above = new Set(paths.flatMap(foldersOf));
    return (path) => own.has(path) || above.has(path) || foldersOf(path).some((folder) => own.has(folder));
}

/** The paths of all folders in which something is. */
function foldersOf(path: string): string[] {
    return [...path.matchAll(/\\/g)].map(({ index }) => path.slice(0, index));
}

/** Whether neither of two folders is in the other, or is the other. */
export function areApart({ path: one }: Item, { path: other }: Item): boolean {
    return one.toLowerCase() !== other.toLowerCase() && !isIn(one, other) && !isIn(other, one);
}

/** Where `path` is in a `folder`: `2025\Cat.jpg`. It is empty for the folder itself. */
export function placeIn(folder: Item, path: string): string {
    return path.slice(folder.path.replace(/\\$/, "").length + 1);
}

/** What has the same place in the folder `to` as `path` has in the folder `from`. */
export function sidestep(path: string, from: Item, to: Item): string {
    const place = placeIn(from, path);
    return place ? `${to.path.replace(/\\$/, "")}\\${place}` : to.path;
}

/** What the `folders` are called: by their names, with as much of where they are as it takes to tell them apart. */
export function namesOf(folders: readonly Item[]): string[] {
    const paths = folders.map(({ path }) => path.split("\\").filter(Boolean));
    const longest = Math.max(...paths.map(({ length }) => length));
    let names: string[] = [];
    for (let parts = 1; parts <= longest && new Set(names).size < folders.length; parts += 1) {
        names = paths.map((path) => path.slice(-parts).join("\\"));
    }
    return names;
}

/** `path` as it is written from the one of the `folders` in which it is: `Photos\2025`. */
export function shortened(path: string, folders: readonly Item[]): string {
    const number = folders.findIndex((folder) => path === folder.path || isIn(path, folder.path));
    if (number < 0) return path;
    return [namesOf(folders)[number], placeIn(folders[number], path)].filter(Boolean).join("\\");
}
