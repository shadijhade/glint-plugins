// The page “Projects”: all that are in the folders which the person picked, and what of them no server has yet.

import { ui, type Block, type Column, type Content, type Page, type Showing, type Stay, type Value } from "glint";
import { from } from "../paths.ts";
import { keep, lookThrough, pickedRoots, spaceIn, takeOff, type Hears, type List, type Project } from "../projects.ts";
import { type State } from "../repository.ts";
import { say } from "../words.ts";
import { firstPage, showFolders } from "./folders.ts";
import { showSpace } from "./space.ts";

/** What the person wants to see: all projects, or those with one of the needs, and of these those with a name. */
interface Wanted {
    need: "all" | keyof typeof NEEDS;
    name: string;
}

/** A project with the folder that it was found in. */
interface Row extends Project {
    root: string;
}

/** What the buttons do, and what a project has: a double click opens it, and its menu can free up its space alone. */
interface Presses {
    lookAgain(): unknown;
    showFolders(): unknown;
    freeUp(only?: Row): unknown;
    open(row: Row): unknown;
}

/** Why there can be work in a project that no server has. */
const NEEDS = {
    changes: ({ git }: Project) => isState(git) && git.changes + git.stashes > 0,
    commits: ({ git }: Project) => isState(git) && git.toPush > 0,
    server: ({ git }: Project) => git === "none" || (isState(git) && !git.hasServer),
};

/** While the folders are looked through, the page changes only after so many milliseconds. Somebody reads there. */
const PAUSE = 500;

export async function projects(page: Stay): Promise<void> {
    const list: List = { roots: await pickedRoots(), hasGit: true };
    const wanted: Wanted = { need: "all", name: "" };
    const hears = hearsFor(page, list);
    let isLooking = false;

    const back = () => page.show(() => (list.roots.length ? overview(list, wanted, presses) : firstPage(changed)));
    const lookAgain = async () => {
        // The page can be used while it is filled for the first time.
        if (isLooking) return;
        isLooking = true;
        try {
            await lookThrough(list, list.roots, hears);
        } finally {
            isLooking = false;
        }
    };
    const changed = async () => {
        const before = list.roots;
        list.roots = await pickedRoots(before);
        back();
        const added = list.roots.filter((root) => !before.includes(root));
        await lookThrough(list, added, hears);
    };
    const presses: Presses = {
        lookAgain,
        showFolders: () => showFolders(page, { list, back, changed }),
        freeUp: (only) =>
            showSpace(page, () => spaceIn(list, only?.path), {
                isForOne: only !== undefined,
                back,
                freed: (gone) => takeOff(list, gone),
            }),
        open: ({ path }) => page.open(path),
    };

    back();
    await lookAgain();
    page.show();
}

function hearsFor(page: Showing, list: List): Hears {
    let told = 0;
    return {
        seen: (n, { name }) => page.progress(say("{folder}: {n} files so far", { folder: name, n })),
        done: (count, of, name) => page.progress(count, of, name),
        async news() {
            if (Date.now() - told < PAUSE) return;
            told = Date.now();
            page.show();
            // Whoever opens a project now leaves the page, and finds this there the next time.
            await keep(list);
        },
    };
}

function overview({ roots, hasGit }: List, wanted: Wanted, presses: Presses): Page {
    const { lookAgain, showFolders, freeUp } = presses;
    const rows = roots.flatMap(({ folder, projects }) => rowsOf(folder.path, projects));
    const { need, name } = wanted;
    const shown = rows.filter((row) => (need === "all" || NEEDS[need](row)) && isCalled(row, name));
    const needs = [
        { value: "all", label: say("All") },
        { value: "changes", label: say("Not committed") },
        { value: "commits", label: say("Not pushed") },
        { value: "server", label: say("No server") },
    ] as const;
    return ui.page(
        say("Projects"),
        aboutWork(rows),
        aboutGit(rows, hasGit),
        rows.length > 0 && [
            ui.columns(
                ui.input(say("Name"), name, { id: "name", change: (now) => void (wanted.name = now) }),
                ui.choice(say("Show"), need, needs, { id: "need", change: (now) => void (wanted.need = now) }),
            ),
            shown.length > 0 ? table(shown, roots.length > 1, presses) : say("None of your projects is like this."),
        ],
        !rows.length && roots.every(({ left }) => left < Infinity) && say("There are no projects in these folders."),
        ui.button(say("Folders…"), showFolders),
        ui.button(say("Look again"), lookAgain, { icon: "refresh-cw" }),
        ui.button(say("Free up space…"), () => freeUp(), { icon: "recycle" }),
    );
}

/** What people most want to know: whether there is anything that could be lost with this PC. */
function aboutWork(rows: Row[]): Content {
    const n = rows.filter((row) => Object.values(NEEDS).some((has) => has(row))).length;
    return n > 0 && say("{n} of {all} projects have work that isn't on a server yet.", { n, all: rows.length });
}

/** Why less is known than there could be. */
function aboutGit(rows: Row[], hasGit: boolean): Content {
    if (!hasGit) {
        return ui.note(say("Git isn't on this PC, so nothing is known of commits. Get it from git-scm.com"), "warn");
    }
    const isAny = rows.some(({ git }) => git === "unreadable" || (isState(git) && git.isPartial));
    return (
        isAny && ui.note(say("Git can't read some of these projects. “git status” in their folders says why"), "warn")
    );
}

/** The projects of a folder, those first that somebody worked on last. */
function rowsOf(root: string, projects: Project[]): Row[] {
    return projects.map((project) => ({ ...project, root })).sort((one, other) => other.worked - one.worked);
}

/** Whether each word of a `name` stands somewhere in the project's own, or in those of the folders around it. */
function isCalled({ root, path }: Row, name: string): boolean {
    const own = from(root, path).toLowerCase();
    const words = name.toLowerCase().split(/\s+/);
    return words.every((word) => own.includes(word));
}

function table(rows: Row[], isGrouped: boolean, { open, freeUp }: Presses): Block {
    const columns: (Column<Row> | false)[] = [
        { title: say("Project"), value: ({ root, path }) => from(root, path) },
        { title: say("Kind"), value: ({ kinds }) => kinds.join(", ") },
        { title: say("Branch"), value: branchOf },
        { title: say("Changes"), value: countOf("changes") },
        rows.some(countOf("stashes")) && { title: say("Stashes"), value: countOf("stashes") },
        { title: say("To push"), value: pushOf },
        rows.some(countOf("toPull")) && { title: say("To pull"), value: countOf("toPull") },
        { title: say("Last worked on"), value: ({ worked }) => worked || null, kind: "date" },
        { title: say("Can be freed"), value: ({ space }) => space || null, kind: "size" },
    ];
    return ui.table(
        columns.filter((column) => column !== false),
        rows,
        {
            open,
            menu: [{ label: say("Free up space…"), press: freeUp, icon: "recycle", when: ({ space }) => space }],
            item: ({ path }) => ({ path, isFolder: true }),
            ...(isGrouped && { group: ({ root }: Row) => root }),
        },
    );
}

function branchOf({ git }: Row): Value {
    if (git === "none") return { chip: say("not in Git"), tone: "bad" };
    if (git === "unreadable" || git?.isPartial) return { chip: say("Git can't read it"), tone: "warn" };
    return git && (git.branch ?? { chip: say("no branch"), tone: "warn" });
}

function pushOf(row: Row): Value {
    const { git } = row;
    return isState(git) && !git.hasServer ? { chip: say("no server"), tone: "bad" } : countOf("toPush")(row);
}

/** How many there are of something. Where there are none, nothing stands, so that the others are seen. */
function countOf(what: "changes" | "stashes" | "toPush" | "toPull"): (project: Project) => number | null {
    return ({ git }) => (isState(git) && git[what]) || null;
}

function isState(git: Project["git"]): git is State {
    return typeof git === "object";
}
