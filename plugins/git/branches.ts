// The branches of a repository, what is done with them, and what goes between them and a server.

import { type Showing } from "glint";
import { ask, attempt, attemptAloud } from "./git.ts";
import { short } from "./log.ts";
import { type Outcome } from "./outcome.ts";
import { type Repository } from "./repository.ts";
import { statusOf, type Status } from "./status.ts";
import { say } from "./words.ts";

export interface Branch {
    /** "main", or "origin/main" for one that is on a server. */
    name: string;
    /** The whole name, which nothing else has: "refs/heads/main". A tag can be called "main" too. */
    path: string;
    /** Whether it is on this PC. Else it is only on the server, or was at the last fetch. */
    isHere: boolean;
    /** Whether it is the one that is checked out in this folder. */
    isCurrent: boolean;
    /** Whether the current branch has all its commits too. */
    isMerged: boolean;
    /** The branch on the server that it follows, if it follows one. */
    upstream?: string;
    /** Whether that isn't there any more. */
    isGone: boolean;
    /** How many commits the server hasn't yet, and how many are only there. */
    ahead: number;
    behind: number;
    /** Its last commit. */
    hash: string;
    title: string;
    who: string;
    when: Date;
}

/** Where Git has the branches that are here. */
const HERE = "refs/heads/";

/** What Git says of each branch. */
const FIELDS = [
    "%(refname)",
    "%(refname:short)",
    "%(HEAD)",
    "%(symref)",
    "%(upstream:short)",
    "%(upstream:track,nobracket)",
    "%(objectname)",
    "%(contents:subject)",
    "%(authorname)",
    "%(authordate:unix)",
];

/** The branches that are here, and after them those that are only on a server. The newest are first. */
export async function branchesOf({ root }: Repository, hasCommit: boolean): Promise<Branch[]> {
    const list = ["for-each-ref", "--sort=-authordate"];
    const [all, merged] = await Promise.all([
        ask(root, [...list, `--format=${FIELDS.join("%00")}`, "refs/heads", "refs/remotes"]),
        hasCommit ? ask(root, [...list, "--format=%(refname:short)", "--merged=HEAD", "refs/heads"]) : "",
    ]);
    const isMerged = new Set(merged.split("\n"));
    const lines = all.split("\n").filter((line) => line);
    const branches = lines.flatMap((line): Branch[] => {
        const [path, name, head, leadsTo, upstream, track, hash, title, who, when] = line.split("\0");
        const isHere = path.startsWith(HERE);
        // "origin/HEAD" only says which branch of the server is the main one.
        if (leadsTo) return [];
        const count = (which: string) => Number(new RegExp(`${which} (\\d+)`).exec(track)?.[1] ?? 0);
        return [
            {
                // When there is a tag called "v1", too, Git calls the branch "heads/v1", and doesn't switch to that.
                name: isHere ? path.slice(HERE.length) : name,
                path,
                isHere,
                isCurrent: head === "*",
                isMerged: isMerged.has(name),
                upstream: upstream || undefined,
                isGone: track === "gone",
                ahead: count("ahead"),
                behind: count("behind"),
                hash,
                title,
                who,
                when: new Date(Number(when) * 1000),
            },
        ];
    });
    const here = branches.filter(({ isHere }) => isHere);
    const followed = new Set(here.map(({ upstream }) => upstream));
    return [...here, ...branches.filter(({ isHere, name }) => !isHere && !followed.has(name))];
}

/** Puts the files of a branch into the folder. For one that is only on a server, that makes one here that follows it. */
export async function switchTo(page: Showing, { root }: Repository, { name, path, isHere }: Branch): Promise<Outcome> {
    // A tag can be called "origin/main" too, so one of a server goes by its whole name. Of one that is here, Git takes
    // only the short one.
    const refusal = await attemptAloud(page, root, ["switch", "--progress", ...(isHere ? [name] : ["--track", path])]);
    if (refusal) return { tone: "bad", note: say("Git didn't switch"), said: refusal };
    const { branch = name } = await statusOf(root);
    return { tone: "good", note: say("The folder has the files of “{name}” now", { name: branch }) };
}

/** Makes a branch that begins where `from` is, which is "HEAD" or a whole name, and switches to it. */
export async function make({ root }: Repository, name: string, from: string): Promise<Outcome> {
    // Git begins at "HEAD" by itself, also before the first commit, when it doesn't know that name yet.
    const start = from === "HEAD" ? [] : [from];
    // Without --no-track, one that begins at a branch of a server would push to that.
    const refusal = await attempt(root, ["switch", "--no-track", "-c", name, ...start]);
    if (refusal) return { tone: "bad", note: say("There is no new branch"), said: refusal };
    return { tone: "good", note: say("“{name}” is there, and what you commit goes into it", { name }) };
}

/** Deletes a branch. Git refuses that while the branch has commits that are nowhere else. */
export async function remove({ root }: Repository, { name, hash }: Branch): Promise<Outcome> {
    const refusal = await attempt(root, ["branch", "-d", "--", name]);
    if (refusal) return { tone: "bad", note: say("The branch is still there"), said: refusal };
    return {
        tone: "good",
        note: say("“{name}” is deleted. Its last commit was {commit}", { name, commit: short(hash) }),
    };
}

/** The names of the servers that a repository knows. */
export async function remotesOf({ root }: Repository): Promise<string[]> {
    return (await ask(root, ["remote"])).split("\n").filter((name) => name);
}

/** Has Git look at what is on the servers. No file changes by that. */
export async function fetch(page: Showing, { root }: Repository): Promise<Outcome> {
    const refusal = await attemptAloud(page, root, ["fetch", "--progress", "--all"]);
    if (refusal) return { tone: "bad", note: say("The fetch didn't go through"), said: refusal };
    return { tone: "good", note: say("This is how it is on the server now") };
}

/** Takes over what is new on the server, unless that has to be joined with commits from here. */
export async function pull(page: Showing, { root }: Repository): Promise<Outcome> {
    const refusal = await attemptAloud(page, root, ["fetch", "--progress"]);
    if (refusal) return { tone: "bad", note: say("The fetch didn't go through"), said: refusal };
    const { ahead, behind } = await statusOf(root);
    if (!behind) return { tone: "good", note: say("There is nothing to pull") };
    if (ahead) {
        const note = say(
            "Here and on the server there are commits that the other side hasn't. Join them in a terminal: “git pull --no-rebase” makes a merge, and “git pull --rebase” puts yours after theirs",
        );
        return { tone: "info", note };
    }
    const refused = await attempt(root, ["merge", "--ff-only", "@{upstream}"]);
    if (refused) return { tone: "bad", note: say("The pull didn't go through"), said: refused };
    return { tone: "good", note: say("{n} commits are pulled", { n: behind }) };
}

/** Gives the server the commits of the current branch. One that isn't there yet is made there, on one of the `remotes`. */
export async function push(
    page: Showing,
    { root }: Repository,
    { branch = "", upstream }: Status,
    remotes: string[],
): Promise<Outcome> {
    const remote = remotes.includes("origin") ? "origin" : remotes[0];
    const target = upstream ? [] : ["--set-upstream", "--", remote, "HEAD"];
    const refusal = await attemptAloud(page, root, ["push", "--progress", ...target]);
    if (!refusal) return { tone: "good", note: say("“{branch}” is pushed", { branch }) };
    if (/\[rejected\].*\((fetch first|non-fast-forward)\)/.test(refusal)) {
        const note = say(
            "The server has commits that aren't here. Pull them first, in “Branches…”, and then push again",
        );
        return { tone: "bad", note };
    }
    return { tone: "bad", note: say("The push didn't go through"), said: refusal };
}
