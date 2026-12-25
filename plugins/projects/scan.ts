// Goes through a folder with projects, and finds which there are and what their tools can make again.

import { find, isForPerson, itemAt, type Item } from "glint";
import { BUILD_NAMES, BUILD_SIGNS, makerOf, type Made } from "./builds.ts";
import { KIND_SIGNS, isCode, kindOf, mainKinds } from "./kinds.ts";
import { folderOf, isInstalled } from "./paths.ts";

/** A folder that a project's tools make again. */
export interface Build extends Made {
    item: Item;
    /** Where the repository begins that it is in. There is nothing when that is above what was looked through. */
    repositoryAt?: string;
}

/** A project, or a folder that belongs to none and has something in it that can be made again. */
export interface Found {
    /** The folder that was looked through. */
    root: Item;
    path: string;
    isProject: boolean;
    /** What it is made with, as "Rust". There is nothing for a repository without code. */
    kinds: string[];
    /** Whether it is a repository of its own, or a second folder that belongs to one. */
    repository?: "own" | "worktree";
    /** The folders of the repositories that are parts of it. */
    submodules: string[];
    /** When the newest of its files was changed, in milliseconds since 1970. It is 0 when there are none. */
    worked: number;
    builds: Build[];
}

/** What is known of a folder that was looked at. */
interface Folder {
    signs: Set<string>;
    /** When the newest of the files in it was changed. */
    newest: number;
    /** What stands in the file ".git", which submodules and worktrees have where others have a folder. */
    gitFile?: string;
}

const SIGNS: ReadonlySet<string> = new Set([...KIND_SIGNS, ...BUILD_SIGNS, ".git", ".git\\"]);

/** What is known of a folder that nothing was found in. */
const NOTHING: Folder = { signs: new Set(), newest: 0 };

/** Folders in which nothing is the person's own work, though there can be thousands of files. See {@link isInstalled}. */
const CLOSED = [".*", "node_modules", "site-packages", "AppData"];

/** What there is on a drive beside that. A folder of a project can have such a name, too. */
const INSTALLED = ["Windows", "Program Files", "Program Files (x86)", "ProgramData"];

/** After how many files somebody hears again how many there were. */
const MANY = 5_000;

/** Finds what is below the folder `root`. `seen` is called now and then with how many files that were so far. */
export async function scan(root: Item, seen: (files: number) => Promise<void>): Promise<Found[]> {
    const skip = [...CLOSED, ...BUILD_NAMES, ...(root.parent ? [] : INSTALLED)];
    const folders = new Map<string, Folder>();
    const builds: Build[] = [];
    const left = [root];
    let count = 0;
    for (const folder of left) {
        const suspects: Item[] = [];
        try {
            for await (const item of find(folder, { skip })) {
                if ((count += 1) % MANY === 0) await seen(count);
                // What a link leads to is somewhere else, and is found there.
                if (item.isLink) continue;
                const about = note(folders, item);
                if (item.name === ".git" && !item.isFolder) about.gitFile = await begin(item);
                if (item.isFolder && BUILD_NAMES.has(item.name.toLowerCase())) suspects.push(item);
            }
        } catch (error) {
            // A search passes over the folders that nobody can read. So does this where it goes on in one of them, but
            // not where the whole drive was unplugged: nothing that was known of it may be forgotten.
            if (folder === root || !isForPerson(error) || !(await itemAt(root.path))) throw error;
        }
        for (const item of suspects.filter(({ parent }) => !isInstalled(parent))) {
            // What is beside it is only known now, as the items come in no order.
            const made = await makerOf(item, (folders.get(item.parent) ?? NOTHING).signs);
            const repositoryAt = nearest(item.parent, root, (path) => hasGit(folders.get(path)));
            if (made) builds.push({ ...made, item, repositoryAt });
            // A folder of the person's own can be called "build", too.
            else if (!isInstalled(item.path)) left.push(item);
        }
    }
    return sort(root, folders, builds);
}

/** Keeps of an `item` what it says about the folder that it is in, and gives what is known of that. */
function note(folders: Map<string, Folder>, item: Item): Folder {
    const folder = folders.get(item.parent) ?? { signs: new Set(), newest: 0 };
    folders.set(item.parent, folder);
    const name = item.name.toLowerCase();
    const signs = item.isFolder ? [`${name}\\`] : [name, `*.${item.type}`];
    for (const sign of signs.filter((sign) => SIGNS.has(sign))) folder.signs.add(sign);
    if (!item.isFolder) folder.newest = Math.max(folder.newest, item.modified.getTime());
    return folder;
}

/** How a text file begins. One that can't be read is as good as empty. */
async function begin(file: Item): Promise<string> {
    const bytes = await file.bytes(0, 4_096).catch(() => new Uint8Array());
    return new TextDecoder().decode(bytes).trim();
}

/** Puts together which `folders` and `builds` are of one project. */
function sort(root: Item, folders: Map<string, Folder>, builds: Build[]): Found[] {
    const all = projectsIn(root, folders);
    for (const build of builds.toSorted((one, other) => one.item.path.length - other.item.path.length)) {
        const { parent } = build.item;
        const owner = ownerOf(parent, root, all) ?? found(root, parent, { isProject: false });
        all.set(owner.path, owner);
        owner.builds.push(build);
    }
    const kinds = new Map<Found, { kind: string; depth: number }[]>();
    for (const [path, { signs, newest }] of folders) {
        const owner = ownerOf(path, root, all);
        if (!owner) continue;
        owner.worked = Math.max(owner.worked, newest);
        const kind = kindOf(signs);
        const depth = path.slice(owner.path.length).split("\\").length;
        if (kind) kinds.set(owner, [...(kinds.get(owner) ?? []), { kind, depth }]);
    }
    for (const [owner, each] of kinds) owner.kinds = mainKinds(each);
    return [...all.values()];
}

/** The projects by their paths. One in another is a part of that, unless it is a repository of its own. */
function projectsIn(root: Item, folders: Map<string, Folder>): Map<string, Found> {
    const all = new Map<string, Found>();
    // A folder comes before what is in it.
    for (const [path, folder] of [...folders].sort(([one], [other]) => one.length - other.length)) {
        const owner = ownerOf(path, root, all);
        if (owner && isSubmodule(folder)) owner.submodules.push(path);
        else if (hasGit(folder)) {
            const repository = isWorktree(folder) ? "worktree" : "own";
            all.set(path, found(root, path, { isProject: true, repository }));
        } else if (!owner && path !== root.path && isCode(folder.signs) && !isInstalled(path)) {
            all.set(path, found(root, path, { isProject: true }));
        }
    }
    // One stray package.json beside all projects doesn't make a single one of them, so this comes last.
    if (!all.size && isCode((folders.get(root.path) ?? NOTHING).signs)) {
        all.set(root.path, found(root, root.path, { isProject: true }));
    }
    return all;
}

function found(root: Item, path: string, about: Pick<Found, "isProject" | "repository">): Found {
    return { root, path, kinds: [], submodules: [], worked: 0, builds: [], ...about };
}

/** What something at `path` belongs to. */
function ownerOf(path: string, root: Item, all: Map<string, Found>): Found | undefined {
    return all.get(nearest(path, root, (above) => all.has(above)) ?? "");
}

function hasGit({ signs }: Folder = NOTHING): boolean {
    return signs.has(".git") || signs.has(".git\\");
}

/** Whether the files of a repository are here for a second time, so that two branches can be worked on. */
function isWorktree({ gitFile = "" }: Folder): boolean {
    return /\/worktrees\/[^/]+$/.test(gitFile);
}

/** Whether the folder has a repository that is a part of the one around it. */
function isSubmodule({ gitFile = "" }: Folder): boolean {
    return /\.git\/(.*\/)?modules\/(?!.*\/worktrees\/)/.test(gitFile);
}

/** The first folder that `is` what is looked for, from the one at `path` up to `root`. */
function nearest(path: string, root: Item, is: (path: string) => boolean): string | undefined {
    for (let at = path; at.length >= root.path.length; at = folderOf(at)) {
        if (is(at)) return at;
    }
    return undefined;
}
