// Reads the commits of a repository: a list of them, or one with all that it changed.

import { ask, parts } from "./git.ts";
import { type Repository } from "./repository.ts";
import { KINDS } from "./status.ts";

export interface Commit {
    hash: string;
    who: string;
    when: Date;
    /** What was written about it. Its first line is the title. */
    message: string;
    /** What the file was called in it whose history this is. */
    path?: string;
}

/** A file in a commit. */
export interface Changed {
    /** What happened to it, in a word or two. */
    kind: string;
    /** Its path in the repository, with `/` between the names. */
    path: string;
    /** The path that it had before. */
    from?: string;
    /** How many lines are new and how many are gone. A file that isn't a text has no lines. */
    added?: number;
    removed?: number;
}

export interface WholeCommit extends Commit {
    mail: string;
    /** Who put it into the repository, and when. That can be somebody else than who wrote it, and later. */
    committer: string;
    committed: Date;
    /** The commits that it goes on from. The first has none, and a merge two or more. */
    parents: string[];
    /** The branches and tags that are at it. */
    names: string[];
    files: Changed[];
}

/** What each commit of a list has, in the order in which `readCommits` takes it. */
const FIELDS = "%H%x00%aN%x00%at%x00%B";

/** The first line of a commit's message. */
export function titleOf({ message }: Commit): string {
    return message.split("\n", 1)[0];
}

/** As much of a commit's hash as people read: hardly ever do two in a repository begin with the same. */
export function short(hash: string): string {
    return hash.slice(0, 7);
}

/** Whether there is a commit in the repository. */
export async function hasCommit({ root }: Repository): Promise<boolean> {
    const { length } = await ask(root, ["rev-parse", "--verify", "--quiet", "HEAD"], { codes: [0, 1] });
    return length > 0;
}

/**
 * The commits from the one called `from` back to the first, or only those that changed something at the `paths`. The path
 * of the repository's own folder is "".
 */
export async function* commitsFrom(
    { root }: Repository,
    from: string,
    paths: readonly string[] = [],
): AsyncGenerator<Commit, void> {
    // There can be more paths than Windows takes as arguments.
    const input = [from, "--", ...paths.filter((path) => path)].map((line) => `${line}\n`).join("");
    const each = parts(root, ["log", "-z", `--format=${FIELDS}`, "--no-show-signature", "--stdin"], { input });
    for await (const hash of each) yield await readCommit(hash, each);
}

/** The commits that changed a file, also under the names that it had before. */
export async function* commitsOfFile({ root }: Repository, path: string): AsyncGenerator<Commit, void> {
    const format = `--format=%x01${FIELDS}`;
    const each = parts(root, ["log", "-z", format, "--name-status", "--follow", "--no-show-signature", "--", path]);
    let commit: Commit | undefined;
    for await (const part of each) {
        if (!part.startsWith("\x01")) {
            // The kind of the change, what the file was called, and if it was renamed, what it was called from then on.
            if (commit && !part.startsWith("\n")) commit.path = part;
            continue;
        }
        if (commit) yield commit;
        commit = await readCommit(part.slice(1), each);
    }
    if (commit) yield commit;
}

/** Takes the fields that follow a commit's hash. */
async function readCommit(hash: string, each: AsyncGenerator<string, void>): Promise<Commit> {
    const next = async () => (await each.next()).value ?? "";
    return { hash, who: await next(), when: dateOf(await next()), message: (await next()).trimEnd() };
}

/** All that there is to know of a commit. */
export async function wholeCommit(repository: Repository, hash: string): Promise<WholeCommit> {
    const { root } = repository;
    const format = "--format=%H%x00%P%x00%D%x00%aE%x00%cN%x00%ct%x00%aN%x00%at%x00%B";
    const text = await ask(root, ["log", "-1", "-z", format, "--no-show-signature", "--decorate=short", hash, "--"]);
    const [whole, parents, names, mail, committer, committed, who, when, message] = text.split("\0");
    const about = { hash: whole, who, mail, when: dateOf(when), message: message.trimEnd() };
    const before = parents ? parents.split(" ") : [];
    return {
        ...about,
        committer,
        committed: dateOf(committed),
        parents: before,
        // "HEAD -> main, tag: v1.0, origin/main"
        names: names
            .split(", ")
            .map((name) => name.replace(/^(HEAD -> |HEAD$|tag: )/, ""))
            .filter((name) => name),
        files: await filesBetween(repository, before.at(0), whole),
    };
}

/** What has changed from one commit to another. Without a commit `before`, all that is there is new. */
export async function filesBetween(
    { root }: Repository,
    before: string | undefined,
    after: string,
): Promise<Changed[]> {
    const commits = before ? [before, after] : ["--root", "--no-commit-id", after];
    const words = (await ask(root, ["diff-tree", "-r", "-z", "--raw", "--numstat", "-M", ...commits])).split("\0");
    const files = new Map<string, Changed>();
    const each = words.values();
    const next = () => each.next().value ?? "";
    for (const word of each) {
        if (word.startsWith(":")) {
            // ":100644 100644 3f2a1c… 8d1e2b… R096", and then its path, or the one before and the one after.
            const [letter] = word.split(" ")[4];
            const from = letter === "R" || letter === "C" ? next() : undefined;
            const path = next();
            files.set(path, { kind: KINDS[letter], path, from });
        } else if (word) {
            // "12\t3\tpath". For a renamed one there is no path yet, and both of them follow. A "-" is for what is no text.
            const [added, removed, ...rest] = word.split("\t");
            const path = rest.join("\t") || (next(), next());
            const file = files.get(path);
            if (file && added !== "-") Object.assign(file, { added: Number(added), removed: Number(removed) });
        }
    }
    return [...files.values()];
}

function dateOf(seconds: string): Date {
    return new Date(Number(seconds) * 1000);
}
