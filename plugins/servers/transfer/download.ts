// What there is to do for a download.

import type { Item, Showing } from "glint";
import { windowsName } from "../names.ts";
import { once } from "../parallel.ts";
import type { Done, Entry, Remote } from "../remote.ts";
import { isOpened, treeOf, type Found } from "./tree.ts";
import { linkJob, type Job } from "./work.ts";

/** What brings the `chosen` files and folders into the folder `to`. Nothing is written yet. */
export async function downloads(
    remote: Remote,
    chosen: readonly Entry[],
    to: Item,
    progress: Showing["progress"],
): Promise<Job[]> {
    // Somebody who chooses a link wants what it leads to.
    const themselves = chosen.map((entry) => ({ ...entry, isLink: false }));
    /** What makes each folder on this PC, once something goes into it. */
    const folders = new Map<Found, () => Promise<Item>>();
    const placeOf = async ({ entry, parent }: Found) => {
        const folder = (parent && (await folders.get(parent)?.())) ?? to;
        return folder.inside(windowsName(entry.name));
    };
    return (await treeOf(remote, themselves, progress)).map((found): Job => {
        const { entry, name } = found;
        const { isFolder, size = 0 } = entry;
        if (isOpened(entry)) {
            const makes = once(async () => (await placeOf(found)).makeFolder());
            folders.set(found, makes);
            return { name, isFolder, size: 0, does: makes };
        }
        if (isFolder) return linkJob(name);
        return {
            name,
            isFolder,
            size,
            does: async (remote, sent) => (await placeOf(found)).write(counted(remote.read(entry), sent)),
        };
    });
}

async function* counted(parts: AsyncIterable<Uint8Array>, sent: Done) {
    for await (const part of parts) {
        yield part;
        await sent(part.length);
    }
}
