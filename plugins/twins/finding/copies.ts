// Finds files with the same content: first by their size, and then part by part, by the hashes of these.

import type { Item } from "glint";
import { groupsBy, type Unread } from "./batch.ts";

/** The most files that are compared. Each takes about 350 bytes of the memory that a plugin has. */
export const MOST_FILES = 750_000;

/** How much of both ends is compared first. Files that only have the same size nearly always differ there. */
const END = 64 << 10;

/** How much is compared at once after that. Where files differ, they aren't read any further. */
const PART = 16 << 20;

/** After how many files it is said how many there are. */
export const OFTEN = 500;

/** What is told while files are compared. */
export type Far =
    /** How many files there are so far. Once these are all, it says how many bytes there are `toRead`. */
    | { files: number; toRead?: number }
    /** So many bytes more are done with. */
    | { read: number; name: string };

/** Finds the copies among `files`, those first that waste the most. */
export async function* copiesAmong(
    files: AsyncIterable<Item>,
    unread: Unread,
): AsyncGenerator<Far | { copies: Item[] }> {
    const bySize = new Map<number, Item[]>();
    let count = 0;
    for await (const file of files) {
        const others = bySize.get(file.size);
        if (others) others.push(file);
        else bySize.set(file.size, [file]);
        count += 1;
        if (count === MOST_FILES) break;
        if (count % OFTEN === 0) yield { files: count };
    }
    const groups = [...bySize.values()].filter(({ length }) => length > 1);
    groups.sort((one, other) => waste(other) - waste(one));
    yield { files: count, toRead: groups.reduce((sum, group) => sum + bytesOf(group), 0) };

    for (const group of groups) {
        const same = yield* compared(group, unread);
        for (const files of same) {
            const copies = await eachOnce(files, unread);
            if (copies.length > 1) yield { copies };
        }
    }
}

/**
 * The files without those that are another one of them: by a second name, or reached in another way, as over a drive
 * that stands for a folder. Such a file would be taken for its own copy, and lost with that.
 */
export async function eachOnce(files: readonly Item[], unread: Unread): Promise<Item[]> {
    const each = await groupsBy(files, unread, async (file) => (await file.identity()).id);
    return each.map(([first]) => first);
}

/** Compares files of one size, and gives the groups in which all have the same content. */
export async function* compared(files: readonly Item[], unread: Unread): AsyncGenerator<Far, Item[][]> {
    const [{ size, name }] = files;
    let left = bytesOf(files);
    let groups = [[...files]];
    for (const [at, length] of partsOf(size)) {
        const split: Item[][] = [];
        for (const group of groups) {
            split.push(...(await groupsBy(group, unread, (file) => file.hash(at, length))));
            const read = group.length * length;
            left -= read;
            yield { read, name };
        }
        groups = split.filter(({ length }) => length > 1);
    }
    if (left > 0) yield { read: left, name };
    return groups;
}

/** How many bytes too many there are when these files are all the same. */
export function waste(files: readonly Item[]): number {
    return bytesOf(files.slice(1));
}

export function bytesOf(files: readonly Item[]): number {
    return files.reduce((sum, { size }) => sum + size, 0);
}

/** The parts of files with this `size` in the order in which they are compared: both ends, and then what is between. */
function partsOf(size: number): [at: number, length: number][] {
    if (size <= 2 * END) return [[0, size]];
    const end = size - END;
    const between = Array.from({ length: Math.ceil((end - END) / PART) }, (_, number): [number, number] => {
        const at = END + number * PART;
        return [at, Math.min(PART, end - at)];
    });
    return [[0, END], [end, END], ...between];
}
