// What has changed in files since the last commit, and what of it is staged.

import { ui, type Call, type Content, type Item, type Value } from "glint";
import { ofChange, showDifferences, sinceLast, type Comparison } from "../diff.ts";
import { askAbout } from "../git.ts";
import { chosenFiles, keptIn, written, type Repository } from "../repository.ts";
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
    /** Whether there are commits that can have it. */
    hasHistory: boolean;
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
        const { item, changes, hasHistory } = picked;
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
                        menu: [
                            {
                                label: say("Show its history"),
                                icon: "rotate-ccw-clock",
                                when: ({ hasHistory }) => hasHistory,
                                press: follow,
                            },
                        ],
                    },
                ),
            before && ui.note(say("It was called “{path}” before", { path: written(before) })),
            changes.length > 1 && ui.choice(say("Show"), part, parts, { change: (value) => look(picked, value) }),
            differences,
            hasHistory && ui.button(say("Show its history"), () => follow(picked)),
        );
    };
    const back = () => page.show(view);
    const follow = ({ item, path }: File) => showHistoryOfFile(page, repository, { item, now: path }, back);

    await look(picked);
    page.show(view);
}

async function lookAt(repository: Repository, items: Item[], paths: string[]): Promise<File[]> {
    const { root } = repository;
    const [status, kept, unknown] = await Promise.all([
        statusOf(root),
        keptIn(repository),
        askAbout(root, ["ls-files", "-z", "--others", "--exclude-standard"], paths),
    ]);
    const news = new Set(unknown);
    return paths.map((path, at) => ({
        item: items[at],
        path,
        // Of a new folder, the status has only the folder itself, and there can be files in it that Git ignores.
        changes: status.changes.filter((change) => change.path === path || (news.has(path) && isIn(path, change))),
        isKept: kept.has(path),
        hasHistory: kept.has(path) && status.commit !== undefined,
    }));
}

function isIn(path: string, folder: Change): boolean {
    return folder.path.endsWith("/") && path.startsWith(folder.path);
}

/** What is to be compared, unless nothing has changed. */
function comparisonOf({ path, changes }: File, part: Part): Comparison | undefined {
    // A file that was taken out of the index and is still there is new, so that all of it isn't staged.
    const picked = changes.find(({ group }) => (group === "staged") === (part === "staged"));
    // The status has a new folder, and not the files in it.
    if (part !== "all" && picked) return ofChange({ ...picked, path });
    return changes.length ? sinceLast({ ...changes[0], path }) : undefined;
}

function stateOf({ changes, isKept }: File): Value {
    if (changes.length > 1) return { chip: say("staged in part"), tone: "warn" };
    if (changes.length) return chipOf(changes[0]);
    return isKept ? say("unchanged") : say("ignored");
}
