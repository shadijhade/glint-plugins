// The list in which the person ticks what goes into a commit, and beside it what is different in a file.

import { ui, type Content, type ListOptions } from "glint";
import { ofChange, showDifferences } from "../diff.ts";
import { listChanges, type Listing } from "../listing.ts";
import { onDisk, written, type Repository } from "../repository.ts";
import { chipOf, pathOf, type Change, type Group, type Status } from "../status.ts";
import { say } from "../words.ts";

export interface Choice {
    listing: Listing;
    ticked: Set<Change>;
    /** Takes what is ticked on the page. */
    tick(changes: readonly Change[]): void;
    /** Lists what there is now at the paths. What was ticked and is as it was stays ticked. */
    take(status: Status, paths: readonly string[]): Promise<void>;
    show(): Content;
}

const GROUPS: Record<Group, string> = { conflict: "In conflict", staged: "Staged", changed: "Changed", new: "New" };

/** As many rows as a table shows. */
const MOST_ROWS = 5_000;

/** Makes such a list, with nothing in it yet. The `menu` has what else can be done with one of the changes. */
export function startChoice(repository: Repository, menu: ListOptions<Change>["menu"]): Choice {
    const opened = new Set<string>();
    let differences: Content;

    const open = async (change: Change) => {
        const { path, files } = change;
        if (!files) {
            differences = [ui.text`**${written(path)}**`, await showDifferences(repository, ofChange(change))];
            return;
        }
        // The files of a new folder take its place, so that each can be ticked.
        const { listing } = choice;
        const inside = files.map((file) => ({ ...change, path: file, files: undefined }));
        listing.changes = listing.changes.flatMap((other) => (other === change ? inside : other));
        if (choice.ticked.delete(change)) inside.forEach((file) => choice.ticked.add(file));
        opened.add(path);
    };
    const choice: Choice = {
        listing: { changes: [], elsewhere: 0, inner: [] },
        ticked: new Set(),
        tick(changes) {
            const unseen = choice.listing.changes.slice(MOST_ROWS).filter((change) => choice.ticked.has(change));
            choice.ticked = new Set([...changes, ...unseen]);
        },
        async take(status, paths) {
            const before = new Set([...choice.ticked].map((change) => JSON.stringify(change)));
            choice.listing = await listChanges(repository, status, paths, opened);
            const same = choice.listing.changes.filter((change) => before.has(JSON.stringify(change)));
            choice.ticked = new Set(same);
        },
        show() {
            const { changes } = choice.listing;
            if (!changes.length) return ui.note(say("Nothing has changed here since the last commit"));
            const gone = new Set(changes.filter(({ kind }) => kind === "deleted").map(({ path }) => path));
            const table = ui.table(
                [
                    { title: say("File"), value: nameOfRow },
                    { title: say("Change"), value: chipOf },
                ],
                changes,
                {
                    pick: "many",
                    picked: choice.ticked,
                    change: choice.tick,
                    open,
                    group: ({ group }) => say(GROUPS[group]),
                    item: ({ path, files }) =>
                        !gone.has(path) && {
                            path: onDisk(repository, path.replace(/\/$/, "")),
                            isFolder: files !== undefined,
                        },
                    menu,
                },
            );
            return differences
                ? ui.columns(table, differences)
                : [table, say("Open a file to see what is different in it")];
        },
    };
    return choice;
}

function nameOfRow(change: Change): string {
    const { path, files } = change;
    return files ? say("{path} ({n} files)", { path: written(path), n: files.length }) : pathOf(change);
}
