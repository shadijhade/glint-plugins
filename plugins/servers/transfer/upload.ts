// What there is to do for sending files to a server.

import type { Item, Showing } from "glint";
import { freeName, namesOf } from "../names.ts";
import { once } from "../parallel.ts";
import type { Entry, Remote } from "../remote.ts";
import { say } from "../words.ts";
import { linkJob, type Job } from "./work.ts";

/** What to do with a file whose name is taken on the server. */
export type WhenTaken = "both" | "replace" | "skip";

/** A folder on the server that something goes into. */
interface Into {
    path: string;
    /** Its name below the one that the person chose, with a `/` at its end. That one has none itself. */
    name: string;
    /** What is in it already. */
    entries: Entry[];
    /** Makes it, if it isn't there yet. */
    make(remote: Remote): Promise<void>;
}

/** What sends the `items` into the folder at `path`, and how many files are left out as their names are taken. */
export async function uploads(
    remote: Remote,
    items: readonly Item[],
    path: string,
    whenTaken: WhenTaken,
    progress: Showing["progress"],
): Promise<{ jobs: Job[]; skipped: number }> {
    const jobs: Job[] = [];
    let skipped = 0;

    const listed = async (path: string) => (await Array.fromAsync(remote.list(path))).flat();

    async function send(items: readonly Item[], into: Into) {
        const before = namesOf(into.entries);
        const taken = namesOf(into.entries);
        for (const item of items) {
            const { isFolder } = item;
            // What came from here a moment ago isn't replaced: two files can have one name when they are from two folders.
            const old = before.take(item.name);
            const isSame = old?.isFolder === isFolder;
            if (isSame && !isFolder && whenTaken === "skip") {
                skipped += 1;
                continue;
            }
            // A folder never takes the place of a file, or a file that of a folder.
            const goesThere = isSame && whenTaken !== "both";
            const name = goesThere ? old.name : freeName(item, taken);
            const path = goesThere ? old.path : remote.childOf(into.path, name, isFolder);
            taken.add({ name, path, isFolder });
            const to = { path, name: into.name + name };
            if (!isFolder) jobs.push(fileJob(item, to, into, !goesThere));
            else if (item.isLink && into.name) jobs.push(linkJob(to.name));
            else await sendFolder(item, to, into, goesThere);
        }
        await progress(say("{n} files and folders so far", { n: jobs.length }));
    }

    async function sendFolder(folder: Item, to: { path: string; name: string }, into: Into, isThere: boolean) {
        const items = await folder.list();
        const make = once(async (remote: Remote) => {
            await into.make(remote);
            if (!isThere && (remote.needsFolders || !items.length)) await remote.makeFolder(to.path);
        });
        jobs.push({ name: to.name, isFolder: true, size: 0, does: make });
        await send(items, { path: to.path, name: `${to.name}/`, entries: isThere ? await listed(to.path) : [], make });
    }

    await send(items, { path, name: "", entries: await listed(path), make: async () => {} });
    return { jobs, skipped };
}

const fileJob = (item: Item, { path, name }: { path: string; name: string }, into: Into, isNew: boolean): Job => ({
    name,
    isFolder: false,
    size: item.size,
    async does(remote, sent) {
        await into.make(remote);
        await remote.write(path, item, sent, isNew);
    },
});
