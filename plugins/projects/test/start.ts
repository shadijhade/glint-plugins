// Starts the plugin for a test, with projects and a Git that are made up.

import {
    startGlint,
    type FileAbout,
    type FileData,
    type Glint,
    type Page,
    type Started,
    type Written,
} from "glint/test";
import plugin from "../main.ts";
import manifest from "../plugin.json" with { type: "json" };

/** The folder in which the person has the projects of the tests. */
export const ROOT = "D:\\Code";

/** What Git says of a repository. Where nothing else is said, a server has all of it. */
export interface Repository {
    /** Its status in Git's format for programs. The lines are those of Git 2.56, but for shorter hashes. */
    status?: string[];
    /** The names of the settings that the plugin asks for, each behind whose it is. */
    settings?: string[];
    /** How many commits are on no server. */
    ahead?: number;
    /** The files that it keeps. */
    keeps?: string[];
    /** What Git says when it doesn't want to read it. */
    refusal?: string;
}

export const ON_MAIN = ["# branch.oid 096eb9ea", "# branch.head main"];

type Options = Omit<Parameters<typeof startGlint>[0], "plugin" | "manifest" | "files">;

interface World extends Options {
    /** The files, by their paths in {@link ROOT}, or by whole ones. */
    files: Record<string, FileData | FileAbout>;
    /** The repositories, by the paths of their folders in there. */
    repositories?: Record<string, Repository>;
    /** Gets the arguments of each Git that was started. */
    calls?: string[][];
    /** Is called with the folder that Git is asked about, right before it answers. */
    asked?(folder?: string): void;
}

export function start({ files, repositories = {}, calls = [], asked, ...options }: World): Promise<Glint> {
    const all: World["files"] = { [`${ROOT}\\`]: null };
    // That of a submodule or a worktree is a file, which the test has.
    for (const path of Object.keys(repositories)) {
        if (!files[`${path}\\.git`]) all[`${ROOT}\\${path}\\.git\\`] = null;
    }
    for (const [path, file] of Object.entries(files)) all[/^\w:/.test(path) ? path : `${ROOT}\\${path}`] = file;
    const git = (args: string[], about: Started) => {
        calls.push(args);
        asked?.(about.folder);
        return answer(repositories, args, about);
    };
    return startGlint({ plugin, manifest, files: all, picked: [ROOT], programs: { git }, ...options });
}

function answer(repositories: Record<string, Repository>, args: string[], { folder = "" }: Started): Written {
    if (args.includes("--version")) return "git version 2.56.1.windows.2\n";
    const isAround = (path: string) => `${folder}\\`.startsWith(`${ROOT}\\${path}\\`);
    // Of several around a folder, it is in the innermost one.
    const [path] = Object.keys(repositories)
        .filter(isAround)
        .sort((one, other) => other.length - one.length);
    if (path === undefined)
        return { code: 128, errors: "fatal: not a git repository (or any of the parent directories): .git\n" };
    const { status = ON_MAIN, settings = ["local", "remote.origin.url"], ahead = 0, ...more } = repositories[path];
    if (more.refusal) return { code: 128, errors: more.refusal };
    if (args.includes("rev-parse")) return "true\n";
    if (args.includes("config")) return settings.length ? ended(settings) : { code: 1 };
    if (args.includes("status")) return ended(status);
    if (args.includes("rev-list")) return `${ahead}\n`;
    if (!args.includes("ls-files")) throw new Error(`The test has no answer to “git ${args.join(" ")}”`);
    const below = `${folder}\\`.slice(`${ROOT}\\${path}\\`.length).replaceAll("\\", "/");
    const kept = (more.keeps ?? []).filter((file) => file.startsWith(below));
    return ended(kept.map((file) => file.slice(below.length)));
}

/** Words as Git writes them with "-z": a NUL ends each. */
function ended(words: string[]): string {
    return words.map((word) => `${word}\0`).join("");
}

/** What stands in some of the columns of a page's table, row by row. */
export function cells(page: Page, ...titles: string[]): unknown[][] {
    const columns = columnsOf(page);
    const places = titles.map((title) => columns.indexOf(title));
    if (places.includes(-1)) throw new Error(`The table has only ${columns.join(", ")}`);
    return page.rows.map((row) => places.map((place) => row[place]));
}

/** What the columns of a page's table are called. */
export function columnsOf(page: Page): string[] {
    const columns: { title: string }[] = page.blocks.find(({ table }) => table)?.table.columns ?? [];
    return columns.map(({ title }) => title);
}
