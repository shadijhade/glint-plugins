// Puts changes away in Git's stash, and takes them back.

import { add, emptySecond, hold, makeSecond, pathsOf, reset } from "./git-index.ts";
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

/**
 * What happened to files that aren't there any more. To bring them back, Git clears away whatever is in their places,
 * so that has to be in the stash too. Its status doesn't name all of it: not what it ignores, and not what is in a
 * folder that has the name of a file.
 */
const GONE = new Set(["deleted", "renamed", "of another type"]);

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

/** Puts the `chosen` changes away. Their files are as in the last commit then. */
export async function putAway(
    { root }: Repository,
    status: Status,
    chosen: readonly Change[],
    name: string,
): Promise<Outcome> {
    const note = `On ${status.branch ?? "(no branch)"}: ${name}`;
    const { changes, gone } = await allOf(root, status, chosen);
    const all = await commitOf(root, status, changes, gone, note);
    const inner = gone.size ? await repositoryIn(root, all) : undefined;
    if (inner) {
        const note = say("“{name}” is a repository of its own now, so nothing was put away", { name: nameOf(inner) });
        return { tone: "bad", note };
    }
    await ask(root, ["stash", "store", "--message", note, all]);

    // From here on nothing can be lost. Git takes away a new file only when it is staged. No other is staged for that:
    // one that was staged and is gone from the folder would be in neither then, and for such a name Git refuses all.
    const added = changes.filter(({ group }) => group === "new");
    await add(root, added);
    // What is in a folder that took the place of a file goes with that folder, and Git doesn't know it any more then.
    // Nor does it know what was staged in a folder that a new file took the place of.
    const news = new Set(added.map(({ path }) => path));
    const isKnown = (path: string) => !isInside(path, gone) && (gone.has(path) || !isInside(path, news));
    const paths = changes.flatMap(pathsOf).filter(isKnown);
    const restore = ["--literal-pathspecs", "restore", "--source=HEAD", "--staged", "--worktree", ...FROM_INPUT];
    const bring = (paths: string[]) => attempt(root, restore, { input: paths.join("\0") });
    // Where only the letter case of a name was changed, Git takes the file away again after it has brought it back.
    const refusal = (await bring(paths)) ?? (gone.size ? await bring([...gone]) : undefined);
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

/**
 * The `chosen` changes, and with them what has the places of files that come back. `gone` are those files, as the last
 * commit has them.
 */
async function allOf(
    root: string,
    status: Status,
    chosen: readonly Change[],
): Promise<{ changes: Change[]; gone: Set<string> }> {
    const isNew = ({ group, kind, from }: Change) => group === "staged" && (kind === "new" || from !== undefined);
    const news = new Set(chosen.filter(isNew).map(({ path }) => path));
    const left = chosen.filter(({ kind }) => GONE.has(kind)).map(({ path, from = path }) => from);
    const gone = new Set(left.filter((path) => !news.has(path)));
    const above = new Set([...gone].flatMap(foldersOf));

    // Something else can be staged there, and that can be a file that was moved from a third place.
    const isInWay = (path: string) => above.has(path) || isInside(path, gone);
    const others = status.changes.filter((one) => one.group !== "new" && isInWay(one.path) && !chosen.includes(one));
    if (others.length) return allOf(root, status, [...chosen, ...others]);

    // Of a folder in the place of a new file that is gone, the status says nothing.
    const places = left.filter((path) => news.has(path));
    const inside = await askAbout(root, ["ls-files", "-z", "--others", "--exclude-standard"], places);
    return { changes: [...chosen, ...inside.map((path): Change => ({ group: "new", kind: "new", path }))], gone };
}

/**
 * Makes the commit that is a stash of the `changes`, and before it the one of what is staged of them. In the places of
 * the files that are `gone` there can be others.
 *
 * “git stash push” would also put away what is staged of other files. So this makes the same commits as that, but from
 * a second index, which has nothing else in it.
 */
async function commitOf(
    root: string,
    status: Status,
    changes: readonly Change[],
    gone: ReadonlySet<string>,
    note: string,
): Promise<string> {
    const second = await makeSecond(root, status, changes);
    const { env } = second;
    const commit = async (message: string, ...parents: string[]) => {
        const tree = (await ask(root, ["write-tree"], { env })).trim();
        const after = parents.flatMap((parent) => ["-p", parent]);
        return (await ask(root, ["commit-tree", ...after, "-F", "-", tree], { input: message })).trim();
    };
    const staged = await commit(`index ${note}`, "HEAD");
    await add(root, changes, env);
    if (gone.size) {
        // With these as in the last commit, Git takes along whatever has their places. Without --force, it says nothing
        // of a folder there that it ignores.
        await reset(root, [...gone], env);
        const above = new Set([...gone].flatMap(foldersOf));
        const files = await askAbout(root, ["ls-files", "-z", "--killed"], [...above], { env });
        const input = [...gone, ...files.filter((path) => above.has(path))].join("\0");
        await ask(root, ["add", "-A", "--force", ...FROM_INPUT], { input, env });
    }
    const all = await commit(note, "HEAD", staged);
    await emptySecond(root, second);
    return all;
}

/** The folders that a path is in, as "a" and "a/b" of "a/b/c.txt". */
function foldersOf(path: string): string[] {
    return [...path.matchAll(/\//g)].map(({ index }) => path.slice(0, index));
}

/** Whether a path is in a folder that has the name of one of the `files`. */
function isInside(path: string, files: ReadonlySet<string>): boolean {
    return foldersOf(path).some((folder) => files.has(folder));
}

/** Another repository in the place of a file. The commit `all` has only its name, so what is in it would be lost. */
async function repositoryIn(root: string, all: string): Promise<string | undefined> {
    const differences = await ask(root, ["diff-tree", "-r", "-z", "--raw", "--no-renames", "HEAD", all]);
    return /:(?!160000)\d+ 160000 [^\0]+\0([^\0]+)/.exec(differences)?.[1];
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
    // Where a whole folder was moved, Git would also move what somebody else has staged in it since.
    const refusal = await attempt(root, ["-c", "merge.directoryRenames=false", "stash", "apply", hash]);
    if (refusal) {
        const note = say(
            "It doesn't fit in all places any more. “Commit…” shows what is in conflict now. The stash is still there",
        );
        return { tone: "bad", note, said: refusal };
    }
    // Git doesn't stage what was staged, and stages new files. All that is as it was then where nothing else has come since.
    const others = new Set(differs.split("\0"));
    const above = new Set([...others].flatMap(foldersOf));
    const isOther = (path: string) => others.has(path) || above.has(path) || isInside(path, others);
    const entries = await Promise.all([entriesBetween(root, hash, staged), entriesBetween(root, base, staged)]);
    await hold(
        root,
        entries.flat().filter(([path]) => !isOther(path)),
    );
    return {
        tone: "good",
        note: say("“{name}” is back in the folder. The stash is there until you drop it", { name }),
    };
}

/**
 * A file that a stash would change, in the folder or in the index, and that has changed here too. Git does all the rest
 * before it says no to such a file.
 */
async function changedHere(root: string, { hash, base, staged, added }: Stash): Promise<string | undefined> {
    const names = ["-r", "-z", "--name-only"];
    const [changed, inIndex, news] = await Promise.all([
        ask(root, ["diff-tree", ...names, "--no-renames", base, hash]),
        ask(root, ["diff-tree", ...names, "--no-renames", base, staged]),
        added ? ask(root, ["ls-tree", ...names, added]) : "",
    ]);
    const paths = (changed + inIndex + news).split("\0").slice(0, -1);
    const tops = new Set(paths.map((path) => path.split("/", 1)[0]));
    const [{ changes }, unknown] = await Promise.all([
        statusOf(root),
        // These are also the files that Git ignores, which it would write over.
        askAbout(root, ["ls-files", "-z", "--others"], [...tops]),
    ]);
    const here = new Set([...unknown, ...changes.flatMap(pathsOf)]);
    // It also clears away a folder that has the name of a file by now, and a file that has the name of a folder.
    const written = new Set((changed + news).split("\0").slice(0, -1));
    const above = new Set([...written].flatMap(foldersOf));
    const isInWay = (path: string) => above.has(path) || isInside(path, written);
    // Git says "lib/" of a repository in this one.
    return (paths.find((path) => here.has(path)) ?? [...here].find(isInWay))?.replace(/\/$/, "");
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
