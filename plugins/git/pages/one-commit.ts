// The page of one commit: what was written about it, its files, and what it changed in them.

import { Refused, ui, type Content, type Item, type Showing, type Value } from "glint";
import { betweenCommits, ofChange, showDifferences, sinceCommit } from "../diff.ts";
import { emptySecond, secondOf } from "../git-index.ts";
import { ask, attempt, stream } from "../git.ts";
import { short, titleOf, wholeCommit, type Changed, type WholeCommit } from "../log.ts";
import { keptIn, nameOf, onDisk, type Repository } from "../repository.ts";
import { say } from "../words.ts";
import { listFiles } from "./files.ts";

export interface Visit {
    repository: Repository;
    hash: string;
    /** The file that this is about, if it is about one. */
    file?: Traced;
    /** Shows the page that led here. */
    back(): void;
    /** Shows the history of a file. */
    follow(file: Followed, back: () => void): unknown;
}

/** A file whose history somebody looks at. */
export interface Followed {
    /** Its path in the repository now, or the last one that it had. */
    now: string;
    /** Whether it isn't there any more. */
    isGone?: boolean;
    /** The file itself, if the person chose it. Only beside that one may something be written. */
    item?: Item;
}

/** The same with the path that it had in a commit. */
export interface Traced extends Followed {
    then: string;
}

/** Shows a commit, and at first what it did to the file that this is about. */
export async function showCommit(page: Showing, visit: Visit): Promise<void> {
    const { repository, file, back, follow } = visit;
    const [commit, kept] = await Promise.all([wholeCommit(repository, visit.hash), keptIn(repository)]);
    const { hash, parents } = commit;
    const isThere = ({ path }: Changed) => kept.has(path);
    const isLost = (changed: Changed) => repository.hasFiles && changed.kind === "deleted" && !isThere(changed);
    const files = listFiles(repository, commit.files, {
        compare: (changed) => betweenCommits(parents.at(0), hash, changed),
        item: (changed) => isThere(changed) && onDisk(repository, changed.path),
        menu: [
            {
                label: say("Show its history"),
                icon: "rotate-ccw-clock",
                press: (changed) => follow({ now: changed.path, isGone: !isThere(changed) }, again),
            },
            {
                label: say("What has changed since"),
                icon: "file-diff",
                when: isThere,
                press: ({ path }) => showSince(page, repository, commit, { now: path, then: path }, again),
            },
            {
                label: say("Bring the file back"),
                icon: "undo-2",
                when: isLost,
                press: ({ path }) => bringBack(page, repository, commit, path),
            },
        ],
    });
    await files.pick(commit.files.find(({ path }) => path === file?.then) ?? commit.files.at(0));

    const view = () => {
        const lost = files.picked && isLost(files.picked) ? files.picked.path : undefined;
        const { item, isGone } = file ?? {};
        return ui.page(
            say("Commit {name}", { name: short(hash) }),
            about(commit),
            files.show(),
            ui.button(say("Back"), back, { icon: "arrow-left", keys: "Escape" }),
            file && [
                item && ui.button(say("Save it as it was then"), () => save(page, repository, commit, item, file.then)),
                !isGone &&
                    ui.button(say("What has changed since"), () => showSince(page, repository, commit, file, again)),
            ],
            lost && ui.button(say("Bring the file back"), () => bringBack(page, repository, commit, lost)),
            ui.button(say("Copy its ID"), () => page.copy(hash)),
        );
    };
    const again = () => page.show(view);
    again();
}

/** What was written about a commit, and by whom. */
function about(commit: WholeCommit): Content {
    const { hash, who, mail, when, committer, committed, parents, names, message } = commit;
    const title = titleOf(commit);
    const more = message.slice(title.length).trim();
    const facts: [string, Value][] = [
        [say("By"), `${who} (${mail})`],
        [say("When"), when],
        [say("Committed by"), committer === who ? null : committer],
        // It is another date when the commit was made anew somewhere else, as in a rebase.
        [say("Committed"), committed.getTime() === when.getTime() ? null : committed],
        [say("Joins"), parents.length > 1 ? { code: parents.map(short).join(", ") } : null],
        [say("Branches and tags"), names.join(", ") || null],
        [say("ID"), { code: hash }],
    ];
    return [ui.text`**${title}**`, more && ui.code(more), ui.facts(facts)];
}

/** Shows all that is different in a file since a commit. After one that deleted it, that is all of the file. */
export async function showSince(
    page: Showing,
    repository: Repository,
    commit: WholeCommit,
    { then, now }: Traced,
    back: () => void,
): Promise<void> {
    const title = say("“{name}” since {commit}", { name: nameOf(now), commit: short(commit.hash) });
    const since = isDeletedBy(commit, then)
        ? ofChange({ group: "new", kind: "new", path: now })
        : sinceCommit(commit.hash, then, now);
    const goBack = ui.button(say("Back"), back, { icon: "arrow-left", keys: "Escape" });
    page.show(ui.page(title, await showDifferences(repository, since), goBack));
}

function isDeletedBy({ files }: WholeCommit, then: string): boolean {
    return files.some(({ path, kind }) => path === then && kind === "deleted");
}

/** Writes a file beside itself as it was in a commit, where it had the path `then`, or before one that deleted it. */
export async function save(
    { notify }: Showing,
    { root }: Repository,
    commit: WholeCommit,
    item: Item,
    then: string,
): Promise<void> {
    const from = isDeletedBy(commit, then) ? commit.parents[0] : commit.hash;
    const place = item.beside(`${item.stem} (${short(from)})${item.name.slice(item.stem.length)}`);
    try {
        const { name } = await place.write(stream(root, ["cat-file", "--filters", `${from}:${then}`]));
        notify(say("“{name}” is saved", { name }));
    } catch (error) {
        if (!(error instanceof Refused)) throw error;
        throw new Error(say("Glint doesn't let a plugin write files of this type, as they can be programs"));
    }
}

/** Puts a file back that a commit deleted, unless there is one again. */
async function bringBack({ notify }: Showing, { root }: Repository, commit: WholeCommit, path: string): Promise<void> {
    const name = nameOf(path);
    if (await ask(root, ["ls-files", "-z", "--cached", "--others", "--", path])) {
        throw new Error(say("There is a “{name}” again, so nothing was changed", { name }));
    }
    // “git restore” would write over a file that has other capitals in its name, or that is called as the folder was.
    const second = await secondOf(root, commit.parents[0]);
    const refusal = await attempt(root, ["checkout-index", "--", path], { env: second.env });
    await emptySecond(root, second);
    if (refusal) throw new Error(refusal);
    notify(say("“{name}” is back in its folder", { name }));
}
