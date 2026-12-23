// Puts changes away in Git's stash, and takes them back.

import { add, emptySecond, hold, makeSecond, pathsOf } from "./git-index.ts";
import { ask, askAbout, attempt, FROM_INPUT } from "./git.ts";
import { type Outcome } from "./outcome.ts";
import { nameOf, type Repository } from "./repository.ts";
import { statusOf, type Change, type Entry, type Status } from "./status.ts";
import { say } from "./words.ts";

export interface Stash {
    hash: string;
    /** What the person called it, or the last commit at that time. */
    name: string;
    /** What Git has as its name: "On main: Half of the parser". */
    note: string;
    when: Date;
    /** The commit on which the changes were made. */
    base: string;
    /** A commit of what was staged. */
    staged: string;
    /** A commit of the new files that weren't staged, if there were any. */
    added?: string;
}

/** What was put away, the newest first. */
export async function stashesOf({ root }: Repository): Promise<Stash[]> {
    const words = (await ask(root, ["stash", "list", "-z", "--format=%H%x00%ct%x00%gs%x00%P"])).split("\0");
    const stashes: Stash[] = [];
    for (let at = 0; at + 4 < words.length; at += 4) {
        const [hash, when, note, parents] = words.slice(at, at + 4);
        const [base, staged, added] = parents.split(" ");
        const name = note.replace(/^(?:WIP on|On) [^:]+: /, "");
        stashes.push({ hash, name, note, when: new Date(Number(when) * 1000), base, staged, added });
    }
    return stashes;
}

/**
 * Puts the `changes` away. Their files are as in the last commit then.
 *
 * “git stash push” would also put away what is staged of other files. So this makes the same commits as that, but from a
 * second index, which has nothing else in it.
 */
export async function putAway(
    { root }: Repository,
    status: Status,
    changes: readonly Change[],
    name: string,
): Promise<Outcome> {
    const second = await makeSecond(root, status, changes);
    const { env } = second;
    const commit = async (message: string, ...parents: string[]) => {
        const tree = (await ask(root, ["write-tree"], { env })).trim();
        const after = parents.flatMap((parent) => ["-p", parent]);
        return (await ask(root, ["commit-tree", ...after, "-F", "-", tree], { input: message })).trim();
    };
    const note = `On ${status.branch ?? "(no branch)"}: ${name}`;
    const staged = await commit(`index ${note}`, "HEAD");
    await add(root, changes, env);
    const all = await commit(note, "HEAD", staged);
    await ask(root, ["stash", "store", "--message", note, all]);

    await emptySecond(root, second);

    // From here on nothing can be lost. Git takes away a new file only when it is staged.
    await add(root, changes);
    const restore = ["--literal-pathspecs", "restore", "--source=HEAD", "--staged", "--worktree", ...FROM_INPUT];
    const refusal = await attempt(root, restore, { input: changes.flatMap(pathsOf).join("\0") });
    if (refusal) {
        const note = say(
            "“{name}” is put away, but Git couldn't change some of the files. A program may have them open",
            {
                name,
            },
        );
        return { tone: "bad", note, said: refusal };
    }
    return { tone: "good", note: say("“{name}” is put away, and the files are as in the last commit", { name }) };
}

/** Puts the changes of a stash into the folder again. The stash stays, so nothing is lost when this doesn't fit any more. */
export async function takeBack({ root }: Repository, stash: Stash): Promise<Outcome> {
    const { hash, name, base, staged } = stash;
    const inWay = await changedHere(root, stash);
    if (inWay) {
        const note = say("“{name}” has changes now that no commit has. Commit them or put them away first", {
            name: nameOf(inWay),
        });
        return { tone: "bad", note };
    }
    const differs = await ask(root, ["diff-index", "--cached", "--name-only", "--no-renames", "-z", base]);
    const refusal = await attempt(root, ["stash", "apply", hash]);
    if (refusal) {
        const note = say(
            "It doesn't fit in all places any more. “Commit…” shows what is in conflict now. The stash is still there",
        );
        return { tone: "bad", note, said: refusal };
    }
    // Git doesn't stage what was staged, and stages new files. All that is as it was then where nothing else has come since.
    const isOther = new Set(differs.split("\0"));
    const entries = await Promise.all([entriesBetween(root, hash, staged), entriesBetween(root, base, staged)]);
    await hold(
        root,
        entries.flat().filter(([path]) => !isOther.has(path)),
    );
    return {
        tone: "good",
        note: say("“{name}” is back in the folder. The stash is there until you drop it", { name }),
    };
}

/**
 * A file that a stash would change, and that has changed in the folder too. Git does all the rest before it says no to such
 * a file.
 */
async function changedHere(root: string, { hash, base, added }: Stash): Promise<string | undefined> {
    const names = ["-r", "-z", "--name-only"];
    const [changed, news] = await Promise.all([
        ask(root, ["diff-tree", ...names, "--no-renames", base, hash]),
        added ? ask(root, ["ls-tree", ...names, added]) : "",
    ]);
    const paths = (changed + news).split("\0").slice(0, -1);
    const tops = new Set(paths.map((path) => path.split("/", 1)[0]));
    const [{ changes }, unknown] = await Promise.all([
        statusOf(root),
        // These are also the files that Git ignores, which it would write over.
        askAbout(root, ["ls-files", "-z", "--others"], [...tops]),
    ]);
    const here = new Set([...changes.flatMap(pathsOf), ...unknown]);
    return paths.find((path) => here.has(path));
}

/** The files that are different in the commit `after`, as they are there. */
async function entriesBetween(root: string, before: string, after: string): Promise<[path: string, Entry][]> {
    const words = (await ask(root, ["diff-tree", "-r", "-z", "--raw", "--no-renames", before, after])).split("\0");
    const entries: [string, Entry][] = [];
    for (let at = 0; at + 1 < words.length; at += 2) {
        // ":100644 100644 3f2a1c… 8d1e2b… M", and then the path.
        const [, mode, , hash] = words[at].split(" ");
        entries.push([words[at + 1], { mode, hash }]);
    }
    return entries;
}

/** Takes a stash out of Git's list. Git keeps what is in it for some weeks, so that it can be brought back. */
export async function drop(repository: Repository, { hash, name }: Stash): Promise<Outcome> {
    const place = (await stashesOf(repository)).findIndex((stash) => stash.hash === hash);
    const refusal = place >= 0 ? await attempt(repository.root, ["stash", "drop", `stash@{${place}}`]) : undefined;
    if (refusal) return { tone: "bad", note: say("The stash is still there"), said: refusal };
    return { tone: "good", note: say("“{name}” is dropped", { name }) };
}

/** Puts a stash that was dropped into the list again. */
export async function bringBack({ root }: Repository, { hash, name, note }: Stash): Promise<Outcome> {
    await ask(root, ["stash", "store", "--message", note, hash]);
    return { tone: "good", note: say("“{name}” is there again", { name }) };
}
