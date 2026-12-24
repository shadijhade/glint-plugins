// Finds the messages in the files that the person chose, and in the folders among them.

import { find, type Item } from "glint";
import { addBox, type Entry, entryOf, MOST_ENTRIES } from "../boxes/entries.ts";
import { type Failures, note, resultsOf, tried } from "./batch.ts";

export const MESSAGES = ["eml", "emlx", "msg", "oft"];
const BOXES = ["mbox", "mbx"];

export const isBox = ({ type }: Item): boolean => BOXES.includes(type);

/** What to look for in folders. A file needs one of the `names` or one of the `types`. */
interface Wanted {
    readonly names?: readonly string[];
    readonly types: readonly string[];
}

/** All that has messages. Outlook packs some of them as "winmail.dat", and Windows puts a number behind a second one. */
const MAIL: Wanted = { names: ["winmail*.dat"], types: [...MESSAGES, ...BOXES, "p7m"] };

/** The chosen files, and what is `wanted` in the chosen folders, each of them once. */
export async function* filesIn(items: readonly Item[], wanted: Wanted, failures: Failures): AsyncGenerator<Item> {
    const seen = new Set<string>();
    const missed = (folder: Item, error: Error) => note(failures, folder, error);
    for (const item of items) {
        const found = item.isFolder ? find(item, { ...wanted, missed }) : [item];
        for await (const file of found) {
            if (file.isFolder || seen.has(file.path)) continue;
            seen.add(file.path);
            yield file;
        }
    }
}

/** Adds all messages in the chosen files and folders to the `entries`. `watch` is called after each step. */
export async function gather(
    items: readonly Item[],
    entries: Entry[],
    failures: Failures,
    watch: () => Promise<void>,
): Promise<void> {
    const boxes: Item[] = [];
    const read = async (file: Item) => {
        if (isBox(file)) return void boxes.push(file);
        return tried(failures, file, () => entryOf(file));
    };
    for await (const entry of resultsOf(filesIn(items, MAIL, failures), read)) {
        if (entry) entries.push(entry);
        if (entries.length >= MOST_ENTRIES) break;
        await watch();
    }
    for (const box of boxes) await tried(failures, box, () => addBox(box, entries, watch));
}
