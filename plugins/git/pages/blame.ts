// Who wrote each line of a file: its lines, under the commits that they come from.

import { format, ui, type Call, type Item, type Showing } from "glint";
import { ask } from "../git.ts";
import { linesOf } from "../lines.ts";
import { hasCommit, titleOf, type Commit } from "../log.ts";
import { chosenFiles, type Repository } from "../repository.ts";
import { say } from "../words.ts";
import { showCommit } from "./one-commit.ts";

interface Line {
    number: number;
    text: string;
    /** The commit that it comes from. It isn't there for a line that no commit has yet. */
    commit?: Commit;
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
    await showLines(page, repository, item, path);
}

async function showLines(page: Showing, repository: Repository, item: Item, path: string): Promise<void> {
    let first = 1;
    let lines: Line[] = [];
    let isMore = false;

    const goTo = async (number: number) => {
        // One more than is shown tells whether there are others after it.
        const found = await linesFrom(repository, path, number, MOST_LINES + 1);
        lines = found.slice(0, MOST_LINES);
        isMore = found.length > MOST_LINES;
        first = number;
    };
    const open = ({ commit }: Line) => {
        if (!commit) return page.notify(say("This line isn't in a commit yet"));
        const file = { item, now: path, then: commit.path ?? path };
        return showCommit(page, { repository, hash: commit.hash, file, back: () => page.show(view) });
    };
    const view = () =>
        ui.page(
            say("Who wrote “{name}”", { name: item.name }),
            ui.table(
                [
                    { title: say("Line"), value: "number", kind: "number" },
                    { title: say("Text"), value: "text", kind: "code" },
                ],
                lines,
                { group: headOf, open },
            ),
            first > 1 && ui.button(say("Show the lines before"), () => goTo(Math.max(1, first - MOST_LINES))),
            isMore && ui.button(say("Show the lines after"), () => goTo(first + MOST_LINES)),
        );

    await goTo(1);
    page.show(view);
}

/** What stands above the lines that come from the same commit. */
function headOf({ commit }: Line): string {
    if (!commit) return say("Not in a commit yet");
    const { who, when } = commit;
    return say("{title}, by {who} on {date}", { title: titleOf(commit), who, date: format.date(when) });
}

/** So many lines from the one with a `number` on, or as many as there are. */
async function linesFrom({ root }: Repository, path: string, number: number, most: number): Promise<Line[]> {
    const range = `${number},+${most}`;
    const commits = new Map<string, Commit>();
    const lines: Line[] = [];
    let commit: Commit | undefined;
    for (const said of await linesOf(root, ["blame", "--porcelain", "-L", range, "--", path])) {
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
        }
    }
    return lines;
}
