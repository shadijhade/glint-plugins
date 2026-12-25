// Git's index, which holds what goes into the next commit. There can be a second one, for a command that is to see only
// some of what is staged.

import { ask, askAbout, FROM_INPUT, git } from "./git.ts";
import { type Change, type Entry, type Status } from "./status.ts";

/** A second index. */
export interface Second {
    /** What a command finds it by. */
    env: Record<string, string>;
    /** What stands for a file that an index hasn't. */
    none: Entry;
}

/** Makes a second index of the last commit and what is staged of the `changes`. */
export async function makeSecond(root: string, { commit }: Status, changes: readonly Change[]): Promise<Second> {
    const second = await secondOf(root, commit && "HEAD");
    await hold(root, entriesOf(changes.filter(isStaged), second), second.env);
    return second;
}

/** Makes a second index of all that a commit has. Without one it is empty. */
export async function secondOf(root: string, commit: string | undefined): Promise<Second> {
    const about = await ask(root, ["rev-parse", "--git-path", "glint-index", "--show-object-format"]);
    const [index, hashes] = about.split("\n");
    const from = commit ? ["--reset", "-i", commit] : ["--empty"];
    await ask(root, ["read-tree", `--index-output=${index}`, ...from]);
    return {
        env: { GIT_INDEX_FILE: index },
        none: { mode: "0", hash: "0".repeat(hashes === "sha256" ? 64 : 40) },
    };
}

/** Leaves next to nothing of it: a plugin can't delete a file. */
export async function emptySecond(root: string, { env }: Second): Promise<void> {
    await ask(root, ["read-tree", "--empty"], { env });
}

/** Has an index hold these files. What stands for `none` takes one out. */
export async function hold(
    root: string,
    files: readonly (readonly [path: string, Entry])[],
    env?: Record<string, string>,
): Promise<void> {
    const input = files.map(([path, { mode, hash }]) => `${mode} ${hash} 0\t${path}\0`).join("");
    await ask(root, ["update-index", "-z", "--index-info"], { input, env });
}

/** The files of the changes as the index has them. */
export function entriesOf(changes: readonly Change[], { none }: Second): [path: string, Entry][] {
    return changes.flatMap((change) =>
        pathsOf(change).map((path): [string, Entry] => [path, path === change.from ? none : (change.entry ?? none)]),
    );
}

/** Stages those of the changes that aren't staged yet, with the files as they are in the folder now. */
export async function add(root: string, changes: readonly Change[], env?: Record<string, string>): Promise<void> {
    const stage = async (some: readonly Change[], codes: readonly number[], ...options: string[]) => {
        const paths = some.flatMap(pathsOf);
        // Without a path, Git would take all files.
        if (!paths.length) return 0;
        const args = ["--literal-pathspecs", "add", "-A", ...options, ...FROM_INPUT];
        return (await git(root, args, { input: paths.join("\0"), env, codes })).code;
    };
    const unstaged = changes.filter((change) => !isStaged(change));
    // Git says no to a file in a folder that it ignores, even when it keeps that file.
    if ((await stage(unstaged, [0, 1])) !== 1) return;
    // What is gone from the folder is staged by now, and Git wouldn't find it again.
    const paths = await askAbout(root, ["ls-files", "-z", "--cached", "--others"], unstaged.flatMap(pathsOf), { env });
    const left = new Set(paths);
    await stage(
        unstaged.filter(({ path }) => left.has(path)),
        [0],
        "--force",
    );
}

/** Has the index hold these files as they are in the last commit. */
export async function reset(root: string, paths: readonly string[], env?: Record<string, string>): Promise<void> {
    if (paths.length) await ask(root, ["reset", "-q", ...FROM_INPUT], { input: paths.join("\0"), env });
}

export function isStaged({ group }: Change): boolean {
    return group === "staged";
}

/** The paths that a change is about. There are two when a file was renamed, and more in a new folder. */
export function pathsOf({ kind, path, from, files = [path] }: Change): string[] {
    return from && kind === "renamed" ? [from, ...files] : files;
}
