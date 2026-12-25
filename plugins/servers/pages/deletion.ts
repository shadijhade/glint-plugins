// The page that says what is deleted on a server, before it is.

import { ui } from "glint";
import { inParallel } from "../parallel.ts";
import { reasonOf } from "../reasons.ts";
import type { Entry, Remote } from "../remote.ts";
import { isOpened, treeOf, type Found } from "../transfer/tree.ts";
import { say } from "../words.ts";
import type { Desk } from "./desk.ts";
import { refresh, type Folder } from "./folder.ts";

/** How many files are deleted at once. */
const AT_ONCE = 8;

/** Finds out what goes with the `chosen` files and folders, and asks whether that is meant. */
export async function deletion(desk: Desk, folder: Folder, chosen: Entry[], signal: AbortSignal): Promise<void> {
    const { server } = folder;
    const all = await treeOf(await desk.connections.to(server, signal), chosen, desk.progress);
    const folders = all.filter(({ entry }) => isOpened(entry));
    const size = all.reduce((sum, { entry }) => sum + (entry.size ?? 0), 0);
    // Not each server says the sizes of files. A link that leads nowhere never has one.
    const isKnown = all.every(({ entry }) => entry.isFolder || entry.isLink || entry.size !== undefined);

    async function deletes(signal: AbortSignal) {
        const remote = await desk.connections.to(server, signal);
        desk.goBack();
        try {
            await remove(remote, remote.removesWhole ? all.filter(({ parent }) => !parent) : all, desk.progress);
        } finally {
            // Also when one of them couldn't be deleted: the others are gone.
            await refresh(desk, folder, signal);
        }
    }

    desk.turnTo(() =>
        ui.page(
            say("Delete from “{name}”?", { name: server.name }),
            ui.note(say("Most servers have no Recycle Bin. What is deleted there is gone"), "warn"),
            ui.facts([
                [say("Files"), all.length - folders.length],
                [say("Folders"), folders.length],
                [say("Size"), isKnown ? { size } : null],
            ]),
            ui.table<Entry>([{ title: say("Name"), value: "name" }], chosen),
            ui.button(say("Delete for good"), ({ signal }) => deletes(signal), { danger: true, icon: "trash" }),
            ui.button(say("Cancel"), desk.goBack, { keys: "Escape" }),
        ),
    );
}

/** Removes the files, and then the folders from the deepest on. It ends at the first that can't be removed. */
async function remove(remote: Remote, all: readonly Found[], progress: Desk["progress"]): Promise<void> {
    let done = 0;
    const removeOne = async ({ entry, name }: Found) => {
        try {
            await remote.remove(entry);
        } catch (error) {
            throw new Error(say("“{name}”: {reason}", { name, reason: reasonOf(error) }));
        }
        done += 1;
        await progress(done, all.length, name);
    };
    await inParallel(
        all.filter(({ entry }) => !isOpened(entry)),
        AT_ONCE,
        removeOne,
    );
    for (const found of all.filter(({ entry }) => isOpened(entry)).reverse()) await removeOne(found);
}
