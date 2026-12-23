// Reads what `git status` says: which branch this is, and what has changed since its last commit.

import { type Item, type Tone, type Value } from "glint";
import { ask } from "./git.ts";
import { written } from "./repository.ts";
import { say } from "./words.ts";

/** Where a change stands on the way into a commit. */
export type Group = "conflict" | "staged" | "changed" | "new";

/** One change. A file that is staged in part has two: what is staged of it, and what has changed since. */
export interface Change {
    group: Group;
    /** What happened to the file, in a word or two. */
    kind: string;
    /** Its path in the repository, with `/` between the names, and at the end of a new folder. */
    path: string;
    /** The path that it had before. */
    from?: string;
    /** The file as it is in Git's index, which is what is staged. A new one isn't in it. */
    entry?: Entry;
    /** The files in a new folder. */
    files?: string[];
}

export interface Entry {
    mode: string;
    hash: string;
}

export interface Status {
    /** The branch. There is none while an older commit is checked out. */
    branch?: string;
    /** The last commit. There is none before the first. */
    commit?: string;
    /** The branch on the server that this one follows. */
    upstream?: string;
    /** How many commits the server hasn't yet, and how many are only there. */
    ahead: number;
    behind: number;
    changes: Change[];
}

/** What a letter of Git's says. */
export const KINDS: Record<string, string> = {
    A: "new",
    M: "changed",
    D: "deleted",
    R: "renamed",
    C: "copied",
    T: "of another type",
};

/** What two letters say of a file in conflict: the first is for this side, the second for the one that came in. */
const CONFLICTS: Record<string, string> = {
    UU: "changed on both sides",
    AA: "new on both sides",
    DD: "deleted on both sides",
    DU: "deleted here, changed there",
    UD: "changed here, deleted there",
    AU: "new here",
    UA: "new there",
};

const TONES: Record<string, Tone> = { new: "good", changed: "warn", deleted: "bad" };

/** Has Git say what `readStatus` reads. What has changed inside of a submodule is that repository's own matter. */
export const STATUS = ["status", "--porcelain=v2", "-z", "--branch", "--ignore-submodules=dirty"];

/** How the repository with this `root` is now. */
export async function statusOf(root: Item | string): Promise<Status> {
    return readStatus(await ask(root, [...STATUS, "--untracked-files=normal"]));
}

/** Reads the status in Git's format for programs, version 2, in which a NUL ends each entry. */
export function readStatus(text: string): Status {
    const status: Status = { ahead: 0, behind: 0, changes: [] };
    const entries = text.split("\0").values();
    for (const entry of entries) {
        const words = entry.split(" ");
        const rest = (from: number) => words.slice(from).join(" ");
        const [kind, letters] = words;
        if (kind === "#") readHead(status, words);
        else if (kind === "1") status.changes.push(...changesOf(letters, rest(8), words));
        // What it was called before is an entry of its own.
        else if (kind === "2") status.changes.push(...changesOf(letters, rest(9), words, entries.next().value));
        else if (kind === "u") status.changes.push({ group: "conflict", kind: CONFLICTS[letters], path: rest(10) });
        else if (kind === "?") status.changes.push({ group: "new", kind: "new", path: rest(1) });
    }
    return status;
}

function readHead(status: Status, [, key, value, second]: string[]): void {
    if (key === "branch.oid" && value !== "(initial)") status.commit = value;
    if (key === "branch.head" && value !== "(detached)") status.branch = value;
    if (key === "branch.upstream") status.upstream = value;
    if (key === "branch.ab") [status.ahead, status.behind] = [Number(value), -Number(second)];
}

/** What is staged of a file, and what has changed since. A dot stands for neither. */
function changesOf([staged, changed]: string, path: string, words: string[], before?: string): Change[] {
    const entry = { mode: words[4], hash: words[7] };
    const letters: [Group, string][] = [
        ["staged", staged],
        ["changed", changed],
    ];
    return letters
        .filter(([, letter]) => letter !== ".")
        .map(([group, letter]) => {
            const from = letter === "R" || letter === "C" ? before : undefined;
            return { group, kind: KINDS[letter], path, from, entry };
        });
}

/** What happened to a file, as a word that stands out in a table. */
export function chipOf({ group, kind }: { group?: Group; kind: string }): Value {
    return { chip: say(kind), tone: group === "conflict" ? "bad" : (TONES[kind] ?? "info") };
}

/** The path of a file as a table has it, with the one before when it was renamed. */
export function pathOf({ path, from }: { path: string; from?: string }): string {
    return from ? say("{path} (was {before})", { path: written(path), before: written(from) }) : written(path);
}
