// The pages on which changes are put away in Git's stash, looked at there, and taken back.

import { ui, type Call, type Showing } from "glint";
import { betweenCommits, sinceLast } from "../diff.ts";
import { listChanges } from "../listing.ts";
import { filesBetween, hasCommit, short } from "../log.ts";
import { showOutcome, type Outcome } from "../outcome.ts";
import { chosenFiles, keptIn, nameOf, onDisk, type Repository } from "../repository.ts";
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
    await showChanges(page, repository, paths);
}

/** Shows what has changed at the paths by now. `typed` is the name that the person has given it before. */
async function showChanges(page: Showing, repository: Repository, paths: string[], typed?: string): Promise<void> {
    const { status, changes } = await read(repository, paths);
    const hindrance = await hindranceIn(repository, status, changes);
    if (hindrance) return showStashes(page, repository, { said: { tone: "info", note: hindrance } });

    const changed = eachOnce(changes);
    // What has changed since a file was staged comes after that.
    const last = new Map(changes.map(({ path, kind }) => [path, kind]));
    const isGone = ({ path }: Change) => last.get(path) === "deleted";
    const files = listFiles(repository, changed, {
        compare: (change) => sinceLast(change, isGone(change)),
        item: (change) => !isGone(change) && onDisk(repository, change.path),
    });
    const names = changed.slice(0, NAMED).map(({ path }) => nameOf(path));
    const usual = names.join(", ") + (changed.length > NAMED ? "…" : "");
    let name = typed ?? usual;
    const put = async () => {
        // The person can have gone on in the meantime.
        const now = await read(repository, paths);
        const hindrance = await hindranceIn(repository, now.status, now.changes);
        const said: Outcome = hindrance
            ? { tone: "info", note: hindrance }
            : await putAway(repository, now.status, now.changes, name.trim() || usual);
        await showStashes(page, repository, { said });
    };
    const back = () => showChanges(page, repository, paths, name === usual ? undefined : name);
    page.show(() =>
        ui.page(
            say("Put changes away"),
            ui.input(say("Name"), name, { change: (typed) => void (name = typed) }),
            files.show(),
            ui.button(say("What was put away before"), () => showStashes(page, repository, { back })),
            ui.button(say("Put {n} files away", { n: changed.length }), put, { main: true }),
        ),
    );
}

/** Whether a change can be put away, as those of submodules can't. One in conflict has to be resolved first. */
export function canBePutAway({ group, entry }: Change): boolean {
    return group !== "conflict" && entry?.mode !== SUBMODULE;
}

/** Puts away all that has changed in a file, or a new folder. */
export async function putPathAway(repository: Repository, path: string): Promise<Outcome> {
    const folder = path.replace(/\/$/, "");
    const { status, changes } = await read(repository, [folder]);
    const hindrance = await hindranceIn(repository, status, changes);
    if (hindrance) return { tone: "info", note: hindrance };
    const name = nameOf(folder);
    const outcome = await putAway(repository, status, changes, name);
    if (outcome.tone !== "good") return outcome;
    const note = say("“{name}” is as in the last commit now. “Put changes away…” can bring back what had changed", {
        name,
    });
    return { tone: "good", note };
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

/** What the page of all stashes has beside them. */
interface Beside {
    /** What came of what was done last. */
    said?: Outcome;
    /** The stash that was dropped by that. */
    dropped?: Stash;
    /** Goes to the page that it was opened from. */
    back?: () => Promise<void>;
}

/** What can be done with a stash. The page of all of them says then what came of it. */
function usesOf(page: Showing, repository: Repository, { back }: Beside) {
    return {
        takeBack: async (stash: Stash) =>
            showStashes(page, repository, { said: await takeBack(repository, stash), back }),
        drop: async (stash: Stash) =>
            showStashes(page, repository, { said: await drop(repository, stash), dropped: stash, back }),
    };
}

/** Shows what was put away. */
async function showStashes(page: Showing, repository: Repository, beside: Beside): Promise<void> {
    const { said, dropped, back } = beside;
    const stashes = await stashesOf(repository);
    const uses = usesOf(page, repository, beside);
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
                      {
                          open: (stash) => showStash(page, repository, stash, uses, show),
                          menu: [
                              { label: say("Take it back"), icon: "undo-2", press: uses.takeBack },
                              { label: say("Drop"), icon: "trash", danger: true, press: uses.drop },
                          ],
                      },
                  )
                : ui.note(say("Nothing is put away")),
            back && ui.button(say("Back"), back, { icon: "arrow-left", keys: "Escape" }),
            dropped &&
                ui.button(say("Bring “{name}” back", { name: dropped.name }), async () =>
                    showStashes(page, repository, { said: await bringBack(repository, dropped), back }),
                ),
        );
    const show = () => page.show(view);
    show();
}

/** Shows what is in a stash. */
async function showStash(
    page: Showing,
    repository: Repository,
    stash: Stash,
    uses: ReturnType<typeof usesOf>,
    back: () => void,
): Promise<void> {
    const { hash, name, when, base, staged, added } = stash;
    const [changed, inIndex, news, kept] = await Promise.all([
        filesBetween(repository, base, hash),
        filesBetween(repository, base, staged),
        added ? filesBetween(repository, undefined, added) : [],
        keptIn(repository),
    ]);
    // Something can be staged of a file that was as in the last commit in the folder, or that wasn't there at all.
    const inFolder = new Set(changed.flatMap(({ path, from }) => [path, from]));
    const onlyStaged = new Set(inIndex.filter(({ path }) => !inFolder.has(path)));
    const isNew = new Set(news);
    const all = [...changed, ...onlyStaged, ...news];
    const files = listFiles(repository, all, {
        compare(file) {
            if (added && isNew.has(file)) return betweenCommits(undefined, added, file);
            return betweenCommits(base, onlyStaged.has(file) ? staged : hash, file);
        },
        item: ({ path }) => kept.has(path) && onDisk(repository, path),
    });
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
            ui.button(say("Drop"), () => uses.drop(stash), { danger: true }),
            ui.button(say("Take it back"), () => uses.takeBack(stash), { main: true }),
        ),
    );
}
