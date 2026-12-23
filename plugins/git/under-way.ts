// Tells when a merge, a rebase or the like has begun and isn't over, and how to go on then.

import { type Item } from "glint";
import { ask } from "./git.ts";
import { type Status } from "./status.ts";
import { say } from "./words.ts";

export type Work = "rebase" | "merge" | "cherry-pick" | "revert" | "bisect";

/** What Git keeps while each of them is under way. A rebase comes first, as it can have a merge in it. */
const SIGNS: readonly [head: string, work: Work][] = [
    ["REBASE_HEAD", "rebase"],
    ["MERGE_HEAD", "merge"],
    ["CHERRY_PICK_HEAD", "cherry-pick"],
    ["REVERT_HEAD", "revert"],
    ["refs/bisect/bad", "bisect"],
];

/** How a page says it, with the ways out. */
const SAID: Record<Work, string> = {
    rebase: "A rebase has stopped here. “Commit…” goes on with it once nothing is in conflict. To undo all of it, run “git rebase --abort” in a terminal",
    merge: "A merge is under way. “Commit…” ends it once nothing is in conflict. To undo it, run “git merge --abort” in a terminal",
    "cherry-pick":
        "A cherry-pick is under way. “Commit…” goes on with it once nothing is in conflict. To undo it, run “git cherry-pick --abort” in a terminal",
    revert: "A revert is under way. “Commit…” goes on with it once nothing is in conflict. To undo it, run “git revert --abort” in a terminal",
    bisect: "Git looks for the commit that broke something (bisect). To end that, run “git bisect reset” in a terminal",
};

/** What is under way in the repository of a folder with this status, if anything is. */
export async function workIn(folder: Item | string, { branch }: Status): Promise<Work | undefined> {
    const input = SIGNS.map(([head]) => `${head}\n`).join("");
    const answers = (await ask(folder, ["cat-file", "--batch-check"], { input })).split("\n");
    const isThere = (at: number) => !answers[at].endsWith(" missing");
    // REBASE_HEAD can be left from one that is over. While one is under way, no branch is checked out.
    return SIGNS.find(([, work], at) => isThere(at) && (work !== "rebase" || !branch))?.[1];
}

/** Says what is under way, and how to undo it. */
export function sayWork(work: Work): string {
    return say(SAID[work]);
}
