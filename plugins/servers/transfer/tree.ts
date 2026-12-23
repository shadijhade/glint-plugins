// All that is in folders on a server, however deep.

import type { Showing } from "glint";
import { inParallel } from "../parallel.ts";
import type { Entry, Remote } from "../remote.ts";
import { say } from "../words.ts";

/** How many folders are looked into at once. */
const AT_ONCE = 4;

export interface Found {
    entry: Entry;
    /** The folder it was found in. What the person chose has none. */
    parent?: Found;
    /** Its name with those of the folders: `photos/2026/cat.jpg`. */
    name: string;
}

/** Whether what is in it belongs to it. What a link leads to doesn't. */
export const isOpened = ({ isFolder, isLink }: Entry) => isFolder && !isLink;

/** The `chosen` files and folders with all that is below them. Each folder comes before what is in it. */
export async function treeOf(
    remote: Remote,
    chosen: readonly Entry[],
    progress: Showing["progress"],
): Promise<Found[]> {
    let all: Found[] = chosen.map((entry) => ({ entry, name: entry.name }));
    let folders = all.filter(({ entry }) => isOpened(entry));
    while (folders.length) {
        const below: Found[] = [];
        await inParallel(folders, AT_ONCE, async (parent) => {
            for await (const some of remote.list(parent.entry.path)) {
                for (const entry of some) below.push({ entry, parent, name: `${parent.name}/${entry.name}` });
                await progress(say("{n} files and folders so far", { n: all.length + below.length }));
            }
        });
        all = all.concat(below);
        folders = below.filter(({ entry }) => isOpened(entry));
    }
    return all;
}
