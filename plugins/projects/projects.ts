// What is known of the person's projects. It is kept until the next time, so that all of them are there at once.

import { folders, store, type Item } from "glint";
import { from, isIn } from "./paths.ts";
import { isGitThere, isInRepository, stateOf, type State } from "./repository.ts";
import { scan, type Found } from "./scan.ts";
import { measure, sizeOf, type Known, type Space } from "./space.ts";
import { findOut } from "./there.ts";
import { inTurns } from "./turns.ts";

export interface Project {
    path: string;
    kinds: string[];
    /** When the newest of its files was changed, in milliseconds since 1970. */
    worked: number;
    /** What Git says of it. There is nothing before it was asked, or when a repository begins above the picked folder. */
    git?: State | "none" | "unreadable";
    /** How many bytes of it its tools can make again. */
    space?: number;
}

/** A folder that the person picked, with what is known of it. */
export interface Root {
    folder: Item;
    projects: Project[];
    /** What can go of the projects that were looked at since the page is open. */
    space: Space;
    /** How many of its projects are still to be looked at. There is no end to them before they were found. */
    left: number;
}

export interface List {
    roots: Root[];
    hasGit: boolean;
}

/** Who wants to know how far it is. */
export interface Hears {
    /** How many files were seen so far in a folder. */
    seen(files: number, folder: Item): Promise<void>;
    /** That `count` of so many projects are done, and what the next one is called. */
    done(count: number, of: number, name: string): Promise<void>;
    /** That more is known than before. */
    news(): Promise<void>;
}

/** What was found in a folder. Not each of these is a project. */
interface Seen {
    root: Root;
    found: Found;
    project?: Project;
}

const KEY = "projects";

/** The projects that were found the last time, by the folders that they are in. */
export async function keptProjects(): Promise<Record<string, Project[]>> {
    return (await store.get(KEY)) ?? {};
}

export function keep({ roots }: List): Promise<void> {
    return store.set(KEY, Object.fromEntries(roots.map(({ folder, projects }) => [folder.path, projects])));
}

/** The folders that are picked now. What is known of them already, `before` has. */
export async function pickedRoots(before: readonly Root[] = []): Promise<Root[]> {
    const kept = await keptProjects();
    return outermost(await folders.all()).map((folder) => {
        const projects = kept[folder.path] ?? [];
        const root = { folder, projects, space: { spares: [], unsure: [] }, left: Infinity };
        return before.find(({ folder: { path } }) => path === folder.path) ?? root;
    });
}

/** The folders of these that are in no other of them. */
export function outermost(folders: readonly Item[]): Item[] {
    return folders.filter(({ path }) => !folders.some((other) => isIn(path, other.path)));
}

/** Finds the projects in these `roots` of the `list`, and then what is to be known of each. */
export async function lookThrough(list: List, roots: readonly Root[], hears: Hears): Promise<void> {
    list.hasGit = await isGitThere();
    const each: Seen[] = [];
    for (const root of roots) {
        each.push(...(await findIn(root, hears)));
        await hears.news();
    }
    // Those first that somebody worked on last. They stand first on the page, too.
    each.sort((one, other) => other.found.worked - one.found.worked);
    const works = [
        // What isn't committed or pushed comes before the sizes, as it can take long to measure folders.
        ...each.map((seen) => ({ ...seen, work: () => askGit(seen, list.hasGit) })),
        ...each.map((seen) => ({ ...seen, work: () => measureIn(seen, list.hasGit) })),
    ];
    await inTurns(
        works,
        async ({ work }) => {
            await work();
            await hears.news();
        },
        (count, { found: { root, path } }) => hears.done(count, works.length, from(root.path, path)),
    );
    await keep(list);
}

async function findIn(root: Root, hears: Hears): Promise<Seen[]> {
    const all = await scan(root.folder, (files) => hears.seen(files, root.folder));
    // What was known of a project stands there until something newer is.
    const before = new Map(root.projects.map((project) => [project.path, project]));
    const each = all.map((found) => ({ root, found, project: projectOf(found, before.get(found.path)) }));
    root.projects = each.flatMap(({ project }) => project ?? []);
    root.space = { spares: [], unsure: [] };
    root.left = each.length;
    return each;
}

function projectOf({ isProject, path, kinds, worked }: Found, before: Project | undefined): Project | undefined {
    return isProject ? { ...before, path, kinds, worked } : undefined;
}

async function askGit({ root, project, found }: Seen, hasGit: boolean): Promise<void> {
    if (!project) return;
    const git = hasGit ? await findOut(found, () => gitOf(found)) : undefined;
    // Somebody has moved or deleted it since it was found.
    if (git === "gone") root.projects = root.projects.filter((other) => other !== project);
    else project.git = git;
}

async function measureIn({ root, found, project }: Seen, hasGit: boolean): Promise<void> {
    const { spares, unsure } = await measure(found, hasGit);
    root.space.spares.push(...spares);
    root.space.unsure.push(...unsure);
    root.left -= 1;
    if (project) project.space = sizeOf(spares);
}

/** What can go of all the projects, or of the one at the path `only`, as far as that is known. */
export function spaceIn({ roots, hasGit }: List, only?: string): Known {
    const isMeant = (path: string) => only === undefined || path === only;
    return {
        spares: roots.flatMap(({ space }) => space.spares.filter(({ path }) => isMeant(path))),
        unsure: roots.flatMap(({ space }) => space.unsure.filter(isMeant)),
        isAll: roots.every(({ left }) => left === 0),
        hasGit,
    };
}

/** Takes off what each of the projects at these paths has less now. */
export async function takeOff(list: List, gone: readonly { path: string; size: number }[]): Promise<void> {
    const projects = new Map(list.roots.flatMap(({ projects }) => projects).map((project) => [project.path, project]));
    for (const { path, size } of gone) {
        const project = projects.get(path);
        if (project?.space) project.space -= size;
    }
    await keep(list);
}

async function gitOf({ root, path, repository, submodules }: Found): Promise<Project["git"]> {
    if (!repository) return (await isInRepository(path)) ? undefined : "none";
    const state = await stateOf(path, repository === "worktree");
    if (!state) return "unreadable";
    for (const submodule of submodules) {
        const own = await findOut({ root, path: submodule }, () => stateOf(submodule, false));
        if (own === "gone") continue;
        if (!own || own === "unreadable") state.isPartial = true;
        else for (const count of ["changes", "stashes", "toPush"] as const) state[count] += own[count];
    }
    return state;
}
