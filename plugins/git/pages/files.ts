// A table of the files that something changed, and below it what is different in one of them.

import { ui, type Content, type ListOptions } from "glint";
import { showDifferences, type Comparison } from "../diff.ts";
import { type Changed } from "../log.ts";
import { type Repository } from "../repository.ts";
import { chipOf, pathOf } from "../status.ts";
import { say } from "../words.ts";

export interface FileList<File> {
    /** The file whose differences are shown. */
    picked?: File;
    pick(file: File | undefined): Promise<void>;
    show(): Content;
}

/** What the page that has the table knows of its files. */
interface About<File> extends Pick<ListOptions<File>, "item" | "menu"> {
    /** Says between which states of a file the differences are. */
    compare(file: File): Comparison;
}

/** Makes such a table. */
export function listFiles<File extends Changed>(
    repository: Repository,
    files: File[],
    { compare, item, menu }: About<File>,
): FileList<File> {
    const isCounted = files.some(({ added }) => added !== undefined);
    let differences: Content;
    const list: FileList<File> = {
        async pick(file) {
            differences = file && (await showDifferences(repository, compare(file)));
            list.picked = file;
        },
        show: () => [
            ui.table(
                [
                    { title: say("File"), value: pathOf },
                    { title: say("Change"), value: chipOf },
                    // Of what isn't in a commit yet, Git counts no lines.
                    ...(isCounted
                        ? [
                              { title: say("New lines"), value: ({ added }: File) => added, kind: "number" as const },
                              {
                                  title: say("Old lines"),
                                  value: ({ removed }: File) => removed,
                                  kind: "number" as const,
                              },
                          ]
                        : []),
                ],
                files,
                {
                    pick: "one",
                    picked: list.picked && [list.picked],
                    change: ([file]) => list.pick(file),
                    open: list.pick,
                    item,
                    menu,
                },
            ),
            differences,
        ],
    };
    return list;
}
