// What has changed in files since the last commit, and what of it is staged.

import { ui, type Call, type Content, type Item, type Value } from "glint";
import { ofChange, showDifferences, sinceLast, type Comparison } from "../diff.ts";
import { ask, askAbout } from "../git.ts";
import { chosenFiles, written, type Repository } from "../repository.ts";
import { chipOf, statusOf, type Change } from "../status.ts";
import { say } from "../words.ts";
import { showHistoryOfFile } from "./history.ts";

/** One of the chosen files. */
interface File {
    item: Item;
    path: string;
    /** There are two when it is staged in part: what is staged, and what isn't. */
    changes: Change[];
    /** Whether Git keeps it, or will with the next commit. */
    isKept: boolean;
}

/** What is shown of a file that is staged in part. */
type Part = "all" | "staged" | "changed";

/** Shows what has changed in the files that the person chose. */
export async function changes({ items, ...page }: Call): Promise<void> {
    const { repository, paths } = await chosenFiles(items);
    const files = await lookAt(repository, items, paths);
    let picked = files.find((file) => file.changes.length) ?? files[0];
    let part: Part = "all";
    let differences: Content;

    const look = async (file: File, shown: Part = "all") => {
        const comparison = comparisonOf(file, shown);
        differences = comparison
            ? await showDifferences(repository, comparison)
            : ui.note(
                  file.isKept ? say("It is as it was in the last commit") : say("Git ignores it, so no commit has it"),
              );
        [picked, part] = [file, shown];
    };
    const view = () => {
        const { item, path, changes, isKept } = picked;
        const before = changes.find(({ from }) => from)?.from;
        const parts: { value: Part; label: string }[] = [
            { value: "all", label: say("All since the last commit") },
            { value: "staged", label: say("What is staged") },
            { value: "changed", label: say("What isn't staged") },
        ];
        return ui.page(
            files.length > 1
                ? say("Changes in {n} files", { n: files.length })
                : say("Changes in “{name}”", { name: item.name }),
            files.length > 1 &&
                ui.table(
                    [
                        { title: say("File"), value: "item" },
                        { title: say("Change"), value: stateOf },
                    ],
                    files,
                    {
                        pick: "one",
                        picked: [picked],
                        change: ([file]) => file && look(file),
                        open: (file) => look(file),
                    },
                ),
            before && ui.note(say("It was called “{path}” before", { path: written(before) })),
            changes.length > 1 && ui.choice(say("Show"), part, parts, { change: (value) => look(picked, value) }),
            differences,
            isKept &&
                ui.button(say("Show its history"), () =>
                    showHistoryOfFile(page, repository, { item, now: path }, back),
                ),
        );
    };
    const back = () => page.show(view);

    await look(picked);
    page.show(view);
}

async function lookAt(repository: Repository, items: Item[], paths: string[]): Promise<File[]> {
    const { root } = repository;
    const [status, kept, unknown] = await Promise.all([
        statusOf(root),
        ask(root, ["ls-files", "-z"]),
        askAbout(root, ["ls-files", "-z", "--others", "--exclude-standard"], paths),
    ]);
    const [names, news] = [new Set(kept.split("\0")), new Set(unknown)];
    return paths.map((path, at) => ({
        item: items[at],
        path,
        // Of a new folder, the status has only the folder itself, and there can be files in it that Git ignores.
        changes: status.changes.filter((change) => change.path === path || (news.has(path) && isIn(path, change))),
        isKept: names.has(path),
    }));
}

function isIn(path: string, folder: Change): boolean {
    return folder.path.endsWith("/") && path.startsWith(folder.path);
}

/** What is to be compared, unless nothing has changed. */
function comparisonOf({ path, changes }: File, part: Part): Comparison | undefined {
    const picked = changes.find(({ group }) => group === part);
    if (picked) return ofChange(picked);
    // The status has a new folder, and not the files in it.
    return changes.length ? sinceLast({ ...changes[0], path }) : undefined;
}

function stateOf({ changes, isKept }: File): Value {
    if (changes.length > 1) return { chip: say("staged in part"), tone: "warn" };
    if (changes.length) return chipOf(changes[0]);
    return isKept ? say("unchanged") : say("ignored");
}
