// Who wrote each line of a file: its lines, under the commits that they come from.

import { format, ui, type Call, type Item, type Showing } from "glint";
import { ask } from "../git.ts";
import { linesOf } from "../lines.ts";
import { hasCommit, short, titleOf, type Commit } from "../log.ts";
import { chosenFiles, type Repository } from "../repository.ts";
import { say } from "../words.ts";
import { openCommit } from "./history.ts";

/** A state of the file that Git keeps: the hash of a commit, and the path that the file had in it. */
interface Kept {
    hash: string;
    path: string;
}

interface Line {
    number: number;
    text: string;
    /** The commit that it comes from. It isn't there for a line that no commit has yet. */
    commit?: Origin;
}

interface Origin extends Commit {
    /** The file before that commit. There was none before the one that began it. */
    before?: Kept;
}

/** A page with the lines of the file as it is now, or as it was before a commit. */
interface Seen {
    repository: Repository;
    item: Item;
    path: string;
    before?: Kept & { commit: Commit };
    /** Shows the page that led here, if one did. */
    back?(): void;
}

/** As many lines as a table shows. */
const MOST_LINES = 5_000;

/** Of longer ones, such as those of a script that was made smaller for the web, only the beginning is shown. */
const MOST_LETTERS = 500;

/** Shows who wrote the lines of the file that the person chose. */
export async function blame({ items: [item], ...page }: Call): Promise<void> {
    const { repository, paths } = await chosenFiles([item]);
    const [path] = paths;
    const start = await item.bytes(0, 8000);
    if (!start.length) throw new Error(say("It is empty"));
    // Git takes a file for a text on the same terms.
    if (start.includes(0)) throw new Error(say("It isn't a text that Git can read line by line"));
    const [isKept, isBegun] = await Promise.all([
        ask(repository.root, ["ls-files", "-z", "--", path]),
        hasCommit(repository),
    ]);
    if (!isKept || !isBegun) throw new Error(say("No commit has it yet"));
    await showLines(page, { repository, item, path });
}

async function showLines(page: Showing, seen: Seen): Promise<void> {
    const { repository, item, path, before, back } = seen;
    const { name } = item;
    let first = 1;
    let lines: Line[] = [];
    let isMore = false;

    const goTo = async (number: number) => {
        // One more than is shown tells whether there are others after it.
        const found = await linesFrom(seen, number, MOST_LINES + 1);
        lines = found.slice(0, MOST_LINES);
        isMore = found.length > MOST_LINES;
        first = number;
    };
    const again = () => page.show(view);
    const open = ({ commit }: Line) => {
        if (!commit) return page.notify(say("This line isn't in a commit yet"));
        const file = { item, now: path, then: commit.path ?? path };
        return openCommit(page, { repository, hash: commit.hash, file, back: again });
    };
    const goBefore = async ({ commit }: Line) => {
        if (!commit?.before) return;
        const { hash, path } = commit.before;
        const size = await ask(repository.root, ["cat-file", "-s", `${hash}:${path}`]);
        if (Number(size) === 0) throw new Error(say("It was empty before that"));
        await showLines(page, { ...seen, before: { hash, path, commit }, back: again });
    };
    const view = () =>
        ui.page(
            before
                ? say("Who wrote “{name}” before {commit}", { name, commit: short(before.commit.hash) })
                : say("Who wrote “{name}”", { name }),
            ui.table(
                [
                    { title: say("Line"), value: "number", kind: "number" },
                    { title: say("Text"), value: "text", kind: "code" },
                ],
                lines,
                {
                    group: headOf,
                    open,
                    menu: [
                        {
                            label: say("Show the commit"),
                            icon: "git-commit-horizontal",
                            when: ({ commit }) => commit,
                            press: open,
                        },
                        {
                            label: say("Show the file before this commit"),
                            icon: "rotate-ccw-clock",
                            when: ({ commit }) => commit?.before,
                            press: goBefore,
                        },
                        {
                            label: say("Copy the commit's ID"),
                            icon: "copy",
                            when: ({ commit }) => commit,
                            press: ({ commit }) => page.copy(commit?.hash ?? ""),
                        },
                    ],
                },
            ),
            first > 1 && ui.button(say("Show the lines before"), () => goTo(Math.max(1, first - MOST_LINES))),
            isMore && ui.button(say("Show the lines after"), () => goTo(first + MOST_LINES)),
            back && ui.button(say("Back"), back, { icon: "arrow-left", keys: "Escape" }),
        );

    await goTo(1);
    again();
}

/** What stands above the lines that come from the same commit. */
function headOf({ commit }: Line): string {
    if (!commit) return say("Not in a commit yet");
    const { who, when } = commit;
    return say("{title}, by {who} on {date}", { title: titleOf(commit), who, date: format.date(when) });
}

/** So many lines from the one with a `number` on, or as many as there are. */
async function linesFrom({ repository, path, before }: Seen, number: number, most: number): Promise<Line[]> {
    const range = `${number},+${most}`;
    const commits = new Map<string, Origin>();
    const lines: Line[] = [];
    let commit: Origin | undefined;
    const file = before ? [before.hash, "--", before.path] : ["--", path];
    for (const said of await linesOf(repository.root, ["blame", "--porcelain", "-L", range, ...file])) {
        if (said.startsWith("\t")) {
            const text = said.length > MOST_LETTERS ? `${said.slice(1, MOST_LETTERS)}…` : said.slice(1);
            // The hash of what no commit has yet is only zeros.
            lines.push({
                number: number + lines.length,
                text,
                commit: /^0+$/.test(commit?.hash ?? "") ? undefined : commit,
            });
            continue;
        }
        // Before each line there is the hash of its commit, and the first time also what is known of that.
        const [key] = said.split(" ", 1);
        const value = said.slice(key.length + 1);
        if (/^[0-9a-f]{40,}$/.test(key)) {
            commit = commits.get(key) ?? { hash: key, who: "", when: new Date(0), message: "" };
            commits.set(key, commit);
        } else if (commit) {
            if (key === "author") commit.who = value;
            if (key === "author-time") commit.when = new Date(Number(value) * 1000);
            if (key === "summary") commit.message = value;
            if (key === "filename") commit.path = value;
            if (key === "previous") commit.before = keptAs(value);
        }
    }
    return lines;
}

/** "0f2e9a0f4dbad9d9d94d35887209562f909c4f10 docs/a file.txt" */
function keptAs(value: string): Kept {
    const [hash] = value.split(" ", 1);
    return { hash, path: value.slice(hash.length + 1) };
}
