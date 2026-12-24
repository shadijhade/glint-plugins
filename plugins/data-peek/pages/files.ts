// Opens the files that the person chose.

import { type Call, type Content, type Item, ui } from "glint";
import { shortName, unique } from "../data/names.ts";
import type { Source } from "../data/table.ts";
import { openSource } from "../readers/open.ts";
import { say } from "../words.ts";
import { reasonOf } from "./reasons.ts";

/** A file with what is in it. No other one here has its `name`. */
type Opened = { readonly item: Item; readonly name: string; readonly source: Source };

/** Files or tables that can't be read, each with what is wrong with it. */
export type Failures = [name: string, reason: string][];

/** Opens all files. Those that can't be read are among the failures, unless there are no others. */
export async function openFiles({ items, progress }: Call): Promise<{ files: Opened[]; failures: Failures }> {
    const names = unique(items.map(({ stem }) => shortName(stem)));
    const files: Opened[] = [];
    const failures: Failures = [];
    for (const [at, item] of items.entries()) {
        const watch = () => progress(at, items.length, item.name);
        await watch();
        try {
            files.push({ item, name: names[at], source: await openSource(item, { most: Infinity, watch }, names[at]) });
        } catch (error) {
            failures.push([item.name, reasonOf(error)]);
        }
    }
    if (files.length === 0) throw new Error(failures[0][1]);
    return { files, failures };
}

/** What the person should know of the files, and why some of them can't be read. */
export function notesOf(files: readonly Opened[], failures: Failures): Content {
    const notes = files.flatMap(({ item, source }) => source.notes.map((note) => [item.name, note]));
    if (files.length + failures.length === 1) return notes.map(([, note]) => ui.note(note));
    return notes.length + failures.length > 0 && ui.table([say("File"), say("What to know")], [...failures, ...notes]);
}
