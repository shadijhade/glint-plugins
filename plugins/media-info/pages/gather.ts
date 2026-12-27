// Collects media files from chosen items and folders, then inspects them with progress and error resilience.

import { find, isForPerson, type Item, type Showing } from "glint";
import { inspectMedia, isMediaExtension } from "../media/inspect.ts";
import { type InspectOptions, MEDIA_TYPES, type MediaReport } from "../media/types.ts";
import { say } from "../words.ts";

export interface InspectedEntry {
    item: Item;
    report: MediaReport;
}

export interface GatheredMedia {
    entries: InspectedEntry[];
    failures: { item: Item; reason: string }[];
    /** True when the input included a folder, used as the save location for batch exports. */
    anchor: Item;
    isFolderBatch: boolean;
}

/** Expands chosen items and folders into deduplicated media items. */
export async function collectMediaItems(
    items: readonly Item[],
    progress: Showing["progress"],
): Promise<{ files: Item[]; isFolderBatch: boolean }> {
    const seen = new Set<string>();
    const files: Item[] = [];
    let isFolderBatch = false;

    const add = (item: Item) => {
        if (item.isFolder || !isMediaExtension(item.type)) return;
        const key = item.path.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        files.push(item);
    };

    for (const item of items) {
        if (item.isFolder) {
            isFolderBatch = true;
            await progress(say("Scanning {name}", { name: item.name }));
            for await (const found of find(item, { types: MEDIA_TYPES })) {
                add(found);
                if (files.length % 100 === 0) {
                    await progress(say("Found {n} media files", { n: files.length }));
                }
            }
        } else {
            add(item);
        }
    }

    files.sort((a, b) => a.path.localeCompare(b.path));
    return { files, isFolderBatch };
}

/** Collects and inspects all media items with live progress and cancellation support. */
export async function gatherAndInspect(
    items: readonly Item[],
    showing: Pick<Showing, "progress" | "signal">,
    options: InspectOptions = {},
): Promise<GatheredMedia> {
    const { files, isFolderBatch } = await collectMediaItems(items, showing.progress);
    if (files.length === 0) {
        throw new Error(say("No supported video or audio files were found"));
    }

    const entries: InspectedEntry[] = [];
    const failures: { item: Item; reason: string }[] = [];
    const singleFile = files.length === 1;

    for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        await showing.progress(i, files.length, file.name);
        try {
            const report = await inspectMedia(file, {
                quick: options.quick ?? false,
                cover: options.cover ?? singleFile,
                sidecars: options.sidecars ?? singleFile,
            });
            entries.push({ item: file, report });
        } catch (error) {
            if (!isForPerson(error)) throw error;
            failures.push({ item: file, reason: error.message });
        }
    }
    await showing.progress(files.length, files.length);

    return {
        entries,
        failures,
        anchor: items[0],
        isFolderBatch,
    };
}
