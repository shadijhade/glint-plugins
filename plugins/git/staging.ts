// Makes a commit of exactly the changes that the person ticked, and leaves alone whatever else is staged.

import { add, emptySecond, entriesOf, hold, isStaged, makeSecond, pathsOf, reset } from "./git-index.ts";
import { ask, askAbout, attempt } from "./git.ts";
import { type Repository } from "./repository.ts";
import { type Change, type Status } from "./status.ts";
import { type Work } from "./under-way.ts";

export interface Draft {
    message: string;
    /** Whether it takes the place of the last commit. */
    isAmended: boolean;
}

/**
 * Commits the `ticked` changes. When Git or a hook refuses, this gives what they said, and all is as it was before.
 *
 * A commit gets what is in Git's index, and there the person may have staged something else, or only a part of a file. So
 * this fills a second index with the last commit and what is ticked, and has Git take that one.
 */
export async function commitTicked(
    { root }: Repository,
    status: Status,
    ticked: readonly Change[],
    { message, isAmended }: Draft,
): Promise<string | undefined> {
    const commit = ["-c", "i18n.commitEncoding=UTF-8", "commit", "--file=-", "--cleanup=whitespace"];
    if (isAmended) commit.push("--amend");
    const inIndex = status.changes.filter((change) => isStaged(change) || change.group === "conflict");
    if (ticked.every(isStaged) && ticked.length === inIndex.length) return attempt(root, commit, { input: message });

    const second = await makeSecond(root, status, ticked);
    await add(root, ticked, second.env);
    // Were it done after the commit, whoever stops this in between would have the old files staged.
    await add(root, ticked);
    const refusal = await attempt(root, commit, { input: message, env: second.env });
    if (refusal) {
        // What a conflict had there can't be put back, and it is resolved anyway.
        const changed = ticked.filter(({ group }) => group === "changed" || group === "new");
        await hold(root, entriesOf(changed, second));
    } else {
        await takeOver(root, status, ticked);
    }
    await emptySecond(root, second);
    return refusal;
}

/** Has the index hold what a new commit has, as a hook can have put more into that. What wasn't ticked stays staged. */
async function takeOver(root: string, { commit, changes }: Status, ticked: readonly Change[]): Promise<void> {
    const since = commit ? [commit, "HEAD"] : ["--root", "--no-commit-id", "HEAD"];
    const committed = await ask(root, ["diff-tree", "-r", "-z", "--name-only", ...since]);
    const taken = new Set(ticked.flatMap(pathsOf));
    const left = new Set(
        changes
            .filter(isStaged)
            .flatMap(pathsOf)
            .filter((path) => !taken.has(path)),
    );
    await reset(
        root,
        committed.split("\0").filter((path) => path && !left.has(path)),
    );
}

/** Goes on with what is under way, now that the `ticked` conflicts are resolved. It gives what Git said when it can't. */
export async function goOn({ root }: Repository, work: Work, ticked: readonly Change[]): Promise<string | undefined> {
    await add(root, ticked);
    return attempt(root, [work, "--continue"]);
}

/** Those of the files that still have the lines with which Git marks a conflict. */
export async function withMarks({ root }: Repository, paths: readonly string[]): Promise<string[]> {
    return askAbout(root, ["grep", "-l", "-z", "-e", "^<<<<<<< "], paths, { codes: [0, 1] });
}
