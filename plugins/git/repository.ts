// Finds the repository that something is in, and how Git calls it there.

import { type Item } from "glint";
import { ask, git } from "./git.ts";
import { say } from "./words.ts";

export interface Repository {
    /** The folder that all its files are in. */
    root: string;
    /** Whether it has files. A bare one is only what Git keeps, and so is the folder ".git". */
    hasFiles: boolean;
}

export interface Chosen {
    repository: Repository;
    /** The paths in the repository, with `/` between the names. That of its own folder is "". */
    paths: string[];
}

/** The repository that the person chose something in. */
export async function chosen(items: readonly Item[]): Promise<Chosen> {
    const [first] = items;
    // A folder can be a repository of its own. That of several items is the one that they are in.
    if (items.length === 1 && first.isFolder) {
        const { repository, prefix } = await lookUp(first.path);
        return { repository, paths: [prefix.replace(/\/$/, "")] };
    }
    const found = new Map<string, Awaited<ReturnType<typeof lookUp>>>();
    for (const { parent } of items) {
        if (!found.has(parent)) found.set(parent, await lookUp(parent));
    }
    const [{ repository }] = found.values();
    if ([...found.values()].some((other) => other.repository.root !== repository.root)) {
        throw new Error(say("Choose files of one repository"));
    }
    return { repository, paths: items.map(({ parent, name }) => `${found.get(parent)?.prefix}${name}`) };
}

/** The same, for what is done with files. */
export async function chosenFiles(items: readonly Item[]): Promise<Chosen> {
    const found = await chosen(items);
    if (!found.repository.hasFiles) throw new Error(say("Here is only what Git itself keeps, and no files to work on"));
    return found;
}

/** The paths of all files that Git keeps in the repository. */
export async function keptIn({ root, hasFiles }: Repository): Promise<Set<string>> {
    return new Set(hasFiles ? (await ask(root, ["ls-files", "-z"])).split("\0") : []);
}

/** Where on the PC a `path` of the repository is. */
export function onDisk({ root }: Repository, path: string): string {
    return `${root.replace(/\\$/, "")}\\${written(path)}`;
}

/** A `path` of a repository as Windows writes it. */
export function written(path: string): string {
    return path.replaceAll("/", "\\");
}

/** The last name in a `path` of a repository. */
export function nameOf(path: string): string {
    return path.slice(path.lastIndexOf("/") + 1);
}

/** The repository that a folder is in, and what the folder's files have before their names there. */
async function lookUp(folder: string): Promise<{ repository: Repository; prefix: string }> {
    const { text } = await git(folder, ["rev-parse", "--is-inside-work-tree", "--show-prefix"], {
        // In English it can be told from other failures that there is no repository.
        env: { LC_ALL: "C" },
    });
    const [isInside, prefix] = text.split("\n");
    return { repository: { root: above(folder, prefix.split("/").length - 1), hasFiles: isInside === "true" }, prefix };
}

/** The folder that is so many `steps` above another one. */
function above(folder: string, steps: number): string {
    const names = folder.replace(/\\$/, "").split("\\");
    const path = names.slice(0, names.length - steps).join("\\");
    return path.includes("\\") ? path : `${path}\\`;
}
