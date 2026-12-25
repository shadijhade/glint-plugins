// The history of files, folders or a branch: its commits, each of which can be opened.

import { ui, type Block, type Call, type ListOptions, type Showing } from "glint";
import { commitsFrom, commitsOfFile, hasCommit, short, titleOf, wholeCommit, type Commit } from "../log.ts";
import { chosen, nameOf, written, type Repository } from "../repository.ts";
import { say } from "../words.ts";
import { save, showCommit, showSince, type Followed, type Visit } from "./one-commit.ts";

/** More commits than that would take too much memory. */
const MOST = 100_000;

/** For how many milliseconds the page stays as it is while more commits come. */
const PAUSE = 400;

export interface Told {
    title: string;
    repository: Repository;
    commits: AsyncIterable<Commit>;
    /** The file whose history this is, if it is that of one. */
    file?: Followed;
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
    file: Followed,
    back?: () => void,
): Promise<void> {
    const title = say("History of “{name}”", { name: nameOf(file.now) });
    return showHistory(page, { title, repository, commits: commitsOfFile(repository, file.now), file, back });
}

/** Shows a commit. The history of each of its files can be opened there. */
export function openCommit(page: Showing, visit: Omit<Visit, "follow">): Promise<void> {
    const follow = (file: Followed, back: () => void) => showHistoryOfFile(page, visit.repository, file, back);
    return showCommit(page, { ...visit, follow });
}

/** Shows commits, from the first ones that come. */
export async function showHistory(page: Showing, { title, repository, commits, file, back }: Told): Promise<void> {
    const known: Commit[] = [];
    let wanted = "";
    const again = () => page.show(view);
    const uses: ListOptions<Commit> = {
        open: ({ hash, path }) =>
            openCommit(page, { repository, hash, file: file && { ...file, then: path ?? file.now }, back: again }),
        menu: menuOf(page, repository, file, again),
    };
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
                      table(filtered(known, wanted), uses, file && known.some(({ path }) => path !== file.now)),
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

/** What can be done with one of the commits, and with the file as it was in that. */
function menuOf(
    page: Showing,
    repository: Repository,
    file: Followed | undefined,
    again: () => void,
): ListOptions<Commit>["menu"] {
    const item = file?.item;
    return [
        item && {
            label: say("Save it as it was then"),
            icon: "save",
            press: async ({ hash, path = file.now }) =>
                save(page, repository, await wholeCommit(repository, hash), item, path),
        },
        file &&
            !file.isGone && {
                label: say("What has changed since"),
                icon: "file-diff",
                press: async ({ hash, path = file.now }) =>
                    showSince(page, repository, await wholeCommit(repository, hash), { ...file, then: path }, again),
            },
        { label: say("Copy its ID"), icon: "copy", press: ({ hash }) => page.copy(hash) },
    ];
}

function table(commits: Commit[], uses: ListOptions<Commit>, hadOtherNames = false): Block {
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
        uses,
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
