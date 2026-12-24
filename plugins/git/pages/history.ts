// The history of files, folders or a branch: its commits, each of which can be opened.

import { ui, type Block, type Call, type Showing } from "glint";
import { commitsFrom, commitsOfFile, hasCommit, short, titleOf, type Commit } from "../log.ts";
import { chosen, written, type Repository } from "../repository.ts";
import { say } from "../words.ts";
import { showCommit, type Traced } from "./one-commit.ts";

/** More commits than that would take too much memory. */
const MOST = 100_000;

/** For how many milliseconds the page stays as it is while more commits come. */
const PAUSE = 400;

export interface Told {
    title: string;
    repository: Repository;
    commits: AsyncIterable<Commit>;
    /** The file whose history this is, if it is that of one. */
    file?: Omit<Traced, "then">;
    /** Shows the page that led here, if one did. */
    back?(): void;
}

/** Shows the history of what the person chose. */
export async function history(given: Call): Promise<void> {
    const { repository, paths } = await chosen(given.items);
    if (!(await hasCommit(repository))) throw new Error(say("There is no commit yet"));
    const [item, ...others] = given.items;
    if (!others.length && !item.isFolder) return showHistoryOfFile(given, repository, { item, now: paths[0] });
    const title = others.length
        ? say("History of {n} items", { n: paths.length })
        : say("History of “{name}”", { name: item.name });
    await showHistory(given, { title, repository, commits: commitsFrom(repository, "HEAD", paths) });
}

export function showHistoryOfFile(
    page: Showing,
    repository: Repository,
    file: Omit<Traced, "then">,
    back?: () => void,
): Promise<void> {
    const title = say("History of “{name}”", { name: file.item.name });
    return showHistory(page, { title, repository, commits: commitsOfFile(repository, file.now), file, back });
}

/** Shows commits, from the first ones that come. */
export async function showHistory(page: Showing, { title, repository, commits, file, back }: Told): Promise<void> {
    const known: Commit[] = [];
    let wanted = "";
    const open = ({ hash, path }: Commit) =>
        showCommit(page, {
            repository,
            hash,
            file: file && { ...file, then: path ?? file.now },
            back: () => page.show(view),
        });
    const view = () =>
        ui.page(
            title,
            known.length === MOST && ui.note(say("These are the newest {n} commits. There are more", { n: MOST })),
            known.length
                ? [
                      ui.input(say("Filter"), wanted, {
                          placeholder: say("Words, a name or the beginning of an ID"),
                          change: (typed) => void (wanted = typed),
                      }),
                      table(filtered(known, wanted), open, file && known.some(({ path }) => path !== file.now)),
                  ]
                : ui.note(say("No commit has it yet")),
            back && ui.button(say("Back"), back, { icon: "arrow-left", keys: "Escape" }),
        );

    // Later on the person can have opened a commit, and then that is what is drawn again.
    let first: typeof view | undefined = view;
    const draw = () => {
        page.show(first);
        first = undefined;
    };
    let due = performance.now() + PAUSE / 4;
    for await (const commit of commits) {
        known.push(commit);
        if (known.length === MOST) break;
        if (performance.now() < due) continue;
        draw();
        await page.progress(say("{n} commits so far", { n: known.length }));
        due = performance.now() + PAUSE;
    }
    draw();
}

function table(commits: Commit[], open: (commit: Commit) => unknown, hadOtherNames = false): Block {
    return ui.table(
        [
            { title: say("Commit"), value: titleOf },
            { title: say("By"), value: "who" },
            { title: say("When"), value: "when", kind: "date" },
            { title: say("ID"), value: ({ hash }) => short(hash), kind: "code" },
            ...(hadOtherNames
                ? [{ title: say("Its name then"), value: ({ path = "" }: Commit) => written(path) }]
                : []),
        ],
        commits,
        { open },
    );
}

/** The commits that have a text in their message, in the name of who made them, or in their ID. */
function filtered(commits: Commit[], text: string): Commit[] {
    const wanted = text.trim().toLocaleLowerCase();
    if (!wanted) return commits;
    return commits.filter(({ message, who, hash }) =>
        [message, who, hash].some((where) => where.toLocaleLowerCase().includes(wanted)),
    );
}
