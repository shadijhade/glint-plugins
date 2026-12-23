// The columns "Last commit" and "Changed by". One `git log` of a folder has them for all that is in it.

import { type Item } from "glint";
import { ask, parts } from "./git.ts";

interface Last {
    who: string;
    when: Date;
}

/** The last commit of each file and folder, by their names. */
type Names = ReadonlyMap<string, Last>;

/** For how many milliseconds the history is looked through. Glint leaves out all that takes over ten seconds. */
const LONGEST = 7_000;

/** Nobody asked for this in so many words, so nothing is fetched from a server for it. */
const env = { GIT_NO_LAZY_FETCH: "1" };

/** What is known of folders, by their paths, and at which commit that was. */
const known = new Map<string, { head: string; names: Promise<Names> }>();

/** The folders that were looked at for each list of items. All items of a list come with the same signal. */
const lists = new WeakMap<AbortSignal, Map<string, Promise<Names>>>();

export async function lastCommit(item: Item, { signal }: { signal: AbortSignal }): Promise<Date | undefined> {
    return (await lastOf(item, signal))?.when;
}

export async function changedBy(item: Item, { signal }: { signal: AbortSignal }): Promise<string | undefined> {
    return (await lastOf(item, signal))?.who;
}

async function lastOf({ parent, name }: Item, signal: AbortSignal): Promise<Last | undefined> {
    const folders = lists.get(signal) ?? new Map<string, Promise<Names>>();
    lists.set(signal, folders);
    const names = folders.get(parent) ?? namesIn(parent);
    folders.set(parent, names);
    return (await names).get(name);
}

async function namesIn(folder: string): Promise<Names> {
    // The code is 128 where there is no repository, and 1 where there is no commit.
    const head = (await ask(folder, ["rev-parse", "--verify", "--quiet", "HEAD"], { codes: [0, 1, 128] })).trim();
    if (!head) return new Map();
    const before = known.get(folder);
    if (before?.head === head) {
        try {
            return await before.names;
        } catch {
            // Whoever looked first has left, and that ended it.
        }
    }
    const names = readNames(folder);
    known.set(folder, { head, names });
    return names;
}

/** Goes back through the commits that changed something in the folder, until each name has come up once. */
async function readNames(folder: string): Promise<Names> {
    const missing = new Set((await ask(folder, ["ls-tree", "-z", "--name-only", "HEAD"], { env })).split("\0"));
    // What follows the last NUL.
    missing.delete("");
    const names = new Map<string, Last>();
    const format = "--format=%x01%an%x00%at";
    const log = ["log", format, "--name-only", "-z", "--relative", "--no-renames", "--no-show-signature", "--", "."];
    let last: Last | undefined;
    let who: string | undefined;
    for await (const part of parts(folder, log, { env, longest: LONGEST })) {
        if (!missing.size) break;
        if (part.startsWith("\x01")) who = part.slice(1);
        else if (who !== undefined) {
            last = { who, when: new Date(Number(part) * 1000) };
            who = undefined;
        } else if (last) {
            // The names of a commit begin on a line of their own, and those in folders with the folder's.
            const [name] = part.replace("\n", "").split("/");
            if (missing.delete(name)) names.set(name, last);
        }
    }
    return names;
}
