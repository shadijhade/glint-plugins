// Asks Git about projects. Nothing here changes anything, and Git runs no program that a repository names in its settings.

import { Exited, run } from "glint";

/** What Git says of a project. */
export interface State {
    /** There is none while an older commit is checked out. */
    branch?: string;
    /** How many files are different from the last commit. */
    changes: number;
    stashes: number;
    /** Whether it knows a server at all. */
    hasServer: boolean;
    /** How many commits are on no server, and how many the server had at the last fetch that aren't here. */
    toPush: number;
    toPull: number;
    /** Whether Git can't read one of its submodules, so that there can be more of all this. */
    isPartial?: boolean;
}

const ENVIRONMENT = {
    // Nobody could answer, and nothing is fetched only to see what has changed.
    GIT_TERMINAL_PROMPT: "0",
    GIT_NO_LAZY_FETCH: "1",
    // Whoever only looks doesn't hinder a Git that the person runs at the same time.
    GIT_OPTIONAL_LOCKS: "0",
    // In English it can be told why something failed.
    LC_ALL: "C",
};

const STATUS = [
    ...["status", "--porcelain=v2", "-z", "--branch", "--show-stash"],
    ...["--untracked-files=normal", "--ignore-submodules=dirty"],
];

export async function isGitThere(): Promise<boolean> {
    try {
        await run("git", ["--version"]);
        return true;
    } catch (error) {
        // The person stopped it, which says nothing about Git.
        if (error instanceof Error && error.name === "AbortError") throw error;
        return false;
    }
}

/**
 * What Git says of the repository in a `folder`. There is nothing when Git can't read it. A worktree has the branches and
 * stashes of the repository that it belongs to, and they count only there.
 */
export async function stateOf(folder: string, isWorktree: boolean): Promise<State | undefined> {
    try {
        const { hasServer, off } = await settingsOf(folder);
        if (!off) return undefined;
        const { hasCommit, ...state } = readStatus(await ask(folder, [...off, ...STATUS]));
        // On a new branch there is no HEAD before its first commit, but others can have commits.
        const own = [...(hasCommit ? ["HEAD"] : []), ...(isWorktree ? [] : ["--branches"])];
        const count = ["rev-list", "--count", ...own, "--not", "--remotes"];
        const toPush = hasServer ? Number(await ask(folder, count)) : 0;
        return { ...state, hasServer, toPush, stashes: isWorktree ? 0 : state.stashes };
    } catch (error) {
        if (error instanceof Exited) return undefined;
        throw error;
    }
}

/** Whether a folder is in a repository, which can begin above it. */
export async function isInRepository(folder: string): Promise<boolean> {
    const text = await ask(folder, ["rev-parse", "--is-inside-work-tree"], [0, 128]);
    return text.trim() === "true";
}

/**
 * Tells whether Git keeps anything of what is at a path, which is that of the `folder` or below it. There is no answer
 * when Git can't read the repository.
 */
export async function keptIn(folder: string): Promise<((path: string) => boolean) | undefined> {
    const kept = new Set<string>();
    try {
        // The names on the disk can have got other capitals since Git heard of them.
        const files = (await ask(folder, ["ls-files", "-z"])).toLowerCase().split("\0");
        for (const file of files.filter(Boolean)) {
            // The file and the folders around it, up to one that is known already.
            for (let path = file; !kept.has(path); path = path.slice(0, Math.max(path.lastIndexOf("/"), 0))) {
                kept.add(path);
            }
        }
    } catch (error) {
        if (!(error instanceof Exited)) throw error;
        if (!error.errors.includes("not a git repository")) return undefined;
    }
    return (path) => kept.has(path.slice(folder.length).toLowerCase().replaceAll("\\", "/").replace(/^\//, ""));
}

async function ask(folder: string, args: readonly string[], codes?: readonly number[]): Promise<string> {
    const settings = ["--no-pager", "-c", "core.fsmonitor=false"];
    const { text } = await run("git", [...settings, ...args], { in: folder, env: ENVIRONMENT, codes });
    return text;
}

/**
 * Whether a repository knows a server, and the arguments that turn `off` the filters which its settings name: they are
 * programs that Git runs for a status. There are none when one has a name that Git would misread there.
 */
async function settingsOf(folder: string): Promise<{ hasServer: boolean; off?: string[] }> {
    const wanted = "^(remote\\..*\\.url|filter\\..*\\.(clean|process))$";
    const asked = ["config", "-z", "--includes", "--show-scope", "--name-only", "--get-regexp", wanted];
    // Before each name stands whose setting it is. The code is 1 where there are none.
    const words = (await ask(folder, asked, [0, 1])).split("\0");
    const own = words.filter((_, at) => ["local", "worktree"].includes(words[at - 1]));
    const filters = own.filter((name) => name.startsWith("filter."));
    const settings = filters.flatMap((name) => [`${name}=`, `${name.slice(0, name.lastIndexOf("."))}.required=false`]);
    return {
        hasServer: own.some((name) => name.startsWith("remote.")),
        off: filters.some((name) => name.includes("=")) ? undefined : settings.flatMap((setting) => ["-c", setting]),
    };
}

/** Reads the status in Git's format for programs, version 2, in which a NUL ends each entry. */
function readStatus(text: string): Omit<State, "hasServer" | "toPush"> & { hasCommit: boolean } {
    const status = { branch: undefined as string | undefined, changes: 0, stashes: 0, toPull: 0, hasCommit: false };
    const entries = text.split("\0").values();
    for (const entry of entries) {
        const [kind, key, value, second] = entry.split(" ");
        if (kind === "#") {
            if (key === "branch.oid") status.hasCommit = value !== "(initial)";
            if (key === "branch.head" && value !== "(detached)") status.branch = value;
            if (key === "branch.ab") status.toPull = -Number(second);
            if (key === "stash") status.stashes = Number(value);
        } else if (kind) {
            status.changes += 1;
            // What it was called before is an entry of its own.
            if (kind === "2") entries.next();
        }
    }
    return status;
}
