// The pages on which changes are put away in Git's stash, looked at there, and taken back.

import { ui, type Call, type Showing } from "glint";
import { betweenCommits, sinceLast } from "../diff.ts";
import { listChanges } from "../listing.ts";
import { filesBetween, hasCommit, short } from "../log.ts";
import { showOutcome, type Outcome } from "../outcome.ts";
import { chosenFiles, nameOf, type Repository } from "../repository.ts";
import { bringBack, drop, putAway, stashesOf, takeBack, type Stash } from "../stashes.ts";
import { statusOf, type Change, type Status } from "../status.ts";
import { sayWork, workIn } from "../under-way.ts";
import { say } from "../words.ts";
import { listFiles } from "./files.ts";

/** How many files give a stash its name, unless the person has a better one. */
const NAMED = 3;

/** What Git's index has as the mode of another repository in this one. */
const SUBMODULE = "160000";

/** Shows what has changed at what the person chose, so that they can put it away. */
export async function stash({ items, ...page }: Call): Promise<void> {
    const { repository, paths } = await chosenFiles(items);
    if (!(await hasCommit(repository))) throw new Error(say("Nothing can be put away before there is a commit"));
    const { status, changes } = await read(repository, paths);
    const hindrance = await hindranceIn(repository, status, changes);
    if (hindrance) return showStashes(page, repository, { tone: "info", note: hindrance });

    const changed = eachOnce(changes);
    // What has changed since a file was staged comes after that.
    const last = new Map(changes.map(({ path, kind }) => [path, kind]));
    const files = listFiles(repository, changed, (change) => sinceLast(change, last.get(change.path) === "deleted"));
    const names = changed.slice(0, NAMED).map(({ path }) => nameOf(path));
    const usual = names.join(", ") + (changed.length > NAMED ? "…" : "");
    let name = usual;
    const put = async () => {
        // The person can have gone on in the meantime.
        const now = await read(repository, paths);
        await showStashes(page, repository, await putAway(repository, now.status, now.changes, name.trim() || usual));
    };
    page.show(() =>
        ui.page(
            say("Put changes away"),
            ui.input(say("Name"), name, { change: (typed) => void (name = typed) }),
            files.show(),
            ui.button(say("What was put away before"), () => showStashes(page, repository)),
            ui.button(say("Put {n} files away", { n: changed.length }), put, { main: true }),
        ),
    );
}

/** The changes at the paths, with each new file by itself. Those of submodules can't be put away. */
async function read(repository: Repository, paths: string[]): Promise<{ status: Status; changes: Change[] }> {
    const status = await statusOf(repository.root);
    const all = new Set(status.changes.map(({ path }) => path));
    const { changes } = await listChanges(repository, status, paths, all);
    return { status, changes: changes.filter(({ entry }) => entry?.mode !== SUBMODULE) };
}

/** One change for each file, in the order of their paths. A file that is staged in part has two. */
function eachOnce(changes: Change[]): Change[] {
    const first = new Map(changes.toReversed().map((change) => [change.path, change]));
    return [...first.values()].sort((one, other) => one.path.localeCompare(other.path));
}

/** Why nothing can be put away now, if that is so. */
async function hindranceIn({ root }: Repository, status: Status, changes: Change[]): Promise<string | undefined> {
    const work = await workIn(root, status);
    if (work && work !== "bisect") return sayWork(work);
    if (!changes.length) return say("Nothing has changed here since the last commit");
    const conflict = changes.find(({ group }) => group === "conflict");
    return conflict && say("“{name}” is in conflict. Resolve that first", { name: nameOf(conflict.path) });
}

/** Shows what was put away, and what came of what was done last. */
async function showStashes(page: Showing, repository: Repository, said?: Outcome, dropped?: Stash): Promise<void> {
    const stashes = await stashesOf(repository);
    const view = () =>
        ui.page(
            say("What is put away"),
            said && showOutcome(said),
            stashes.length
                ? ui.table(
                      [
                          { title: say("Name"), value: "name" },
                          { title: say("Put away"), value: "when", kind: "date" },
                      ],
                      stashes,
                      { open: (stash) => showStash(page, repository, stash, back) },
                  )
                : ui.note(say("Nothing is put away")),
            dropped &&
                ui.button(say("Bring “{name}” back", { name: dropped.name }), async () =>
                    showStashes(page, repository, await bringBack(repository, dropped)),
                ),
        );
    const back = () => page.show(view);
    back();
}

/** Shows what is in a stash. */
async function showStash(page: Showing, repository: Repository, stash: Stash, back: () => void): Promise<void> {
    const { hash, name, when, base, added } = stash;
    const [changed, news] = await Promise.all([
        filesBetween(repository, base, hash),
        added ? filesBetween(repository, undefined, added) : [],
    ]);
    const isNew = new Set(news);
    const all = [...changed, ...news];
    const files = listFiles(repository, all, (file) =>
        added && isNew.has(file) ? betweenCommits(undefined, added, file) : betweenCommits(base, hash, file),
    );
    await files.pick(all.at(0));
    page.show(() =>
        ui.page(
            name,
            ui.facts([
                [say("Put away"), when],
                [say("After the commit"), short(base)],
            ]),
            files.show(),
            ui.button(say("Back"), back, { icon: "arrow-left", keys: "Escape" }),
            ui.button(say("Drop"), async () => showStashes(page, repository, await drop(repository, stash), stash), {
                danger: true,
            }),
            ui.button(
                say("Take it back"),
                async () => showStashes(page, repository, await takeBack(repository, stash)),
                {
                    main: true,
                },
            ),
        ),
    );
}
