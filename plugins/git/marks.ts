// Marks what has changed in a folder that somebody opened, and says above it which branch that is.

import { Exited, format, type Item, type Marks, type Tone } from "glint";
import { ask } from "./git.ts";
import { short } from "./log.ts";
import { nameOf } from "./repository.ts";
import { STATUS, readStatus, type Change, type Group, type Status } from "./status.ts";
import { workIn, type Work } from "./under-way.ts";
import { say } from "./words.ts";

interface Mark {
    text: string;
    tone?: Tone;
    tip?: string;
}

/** The groups of changes, from the one that matters most, with how a folder says how many of each are in it. */
const GROUPS: readonly { group: Group; tone: Tone; count: string }[] = [
    { group: "conflict", tone: "bad", count: "{n} in conflict" },
    { group: "changed", tone: "warn", count: "{n} changed" },
    { group: "staged", tone: "info", count: "{n} staged" },
    { group: "new", tone: "good", count: "{n} new" },
];

/** How the mark above the files says that something is under way. */
const WORKING: Record<Work, string> = {
    rebase: "{branch}, rebasing",
    merge: "{branch}, merging",
    "cherry-pick": "{branch}, cherry-picking",
    revert: "{branch}, reverting",
    bisect: "{branch}, bisecting",
};

/** What stands beside the files of a `folder`, by their names. */
export async function marks(folder: Item): Promise<Marks> {
    try {
        return marksOf(await look(folder));
    } catch (error) {
        // It is in no repository, or in one that Git doesn't trust.
        if (error instanceof Error && error.cause instanceof Exited) return {};
        throw error;
    }
}

interface Found {
    status: Status;
    /** The path of the folder in the repository, with a `/` at its end. That of the repository's own is empty. */
    prefix: string;
    work?: Work;
}

async function look(folder: Item): Promise<Found> {
    const [prefix, guard] = await Promise.all([ask(folder, ["rev-parse", "--show-prefix"]), guarded(folder)]);
    const env = { GIT_NO_LAZY_FETCH: "1" };
    const status = readStatus(await ask(folder, [...guard, ...STATUS, "--untracked-files=normal", "--", "."], { env }));
    // Each question takes Git a moment, so this one is left out where nothing points to it.
    const isLikely = !status.branch || status.changes.some(({ group }) => group === "conflict" || group === "staged");
    return { status, prefix: prefix.trimEnd(), work: isLikely ? await workIn(folder, status) : undefined };
}

/**
 * Arguments with which Git runs no program that the repository names in its own settings: whoever opens a folder that
 * came out of an archive hasn't asked for that.
 */
async function guarded(folder: Item): Promise<string[]> {
    const programs = "^filter\\..*\\.(clean|process)$";
    const asked = ["config", "-z", "--includes", "--show-scope", "--name-only", "--get-regexp", programs];
    // The code is 1 where there are none.
    const words = (await ask(folder, asked, { codes: [0, 1] })).split("\0");
    const own = words.filter((_, at) => ["local", "worktree"].includes(words[at - 1]));
    const filters = new Set(own.map((key) => key.slice(0, key.lastIndexOf("."))));
    // Such a name can't be told from its value.
    if ([...filters].some((filter) => filter.includes("="))) throw new Error(`Nothing turns off ${own.join(", ")}`);
    const off = [...filters].flatMap((filter) => [
        `${filter}.clean=`,
        `${filter}.process=`,
        `${filter}.required=false`,
    ]);
    return ["core.fsmonitor=false", ...off].flatMap((setting) => ["-c", setting]);
}

function marksOf({ status, prefix, work }: Found): Marks {
    /** The changes by the names in this folder, and in each by the file's path. */
    const names = new Map<string, Map<string, Change[]>>();
    const isNew = status.changes.some(({ path }) => prefix.startsWith(path));
    for (const change of isNew ? [] : status.changes) {
        const [name] = change.path.slice(prefix.length).split("/");
        const files = names.get(name) ?? new Map<string, Change[]>();
        files.set(change.path, [...(files.get(change.path) ?? []), change]);
        names.set(name, files);
    }
    const all = new Map([...names.values()].flatMap((files) => [...files]));
    const marks: [string, Mark][] = [...names].map(([name, files]) => {
        const changes = files.get(prefix + name) ?? files.get(`${prefix}${name}/`);
        return [name, changes ? markOfFile(changes) : markOfFolder(files)];
    });
    return Object.fromEntries([...marks, [".", markAbove(status, all, { isNew, work })]]);
}

function markOfFile(changes: Change[]): Mark {
    const [first] = strongest(changes);
    const staged = changes.find(({ group }) => group === "staged");
    const { group, kind, from } = first;
    if (group === "conflict") {
        return { text: say("conflict"), tone: "bad", tip: say("In conflict: {kind}", { kind: say(kind) }) };
    }
    if (group === "new") return { text: say("new"), tone: "good", tip: say("No commit has it yet") };
    if (group === "changed") {
        const tip = staged ? say("Staged in part. The rest has changed since") : say("Changed since the last commit");
        return { text: say("changed"), tone: "warn", tip };
    }
    if (kind === "renamed" && from) {
        return {
            text: say("renamed"),
            tone: "info",
            tip: say("Staged. It was called “{name}”", { name: nameOf(from) }),
        };
    }
    return { text: say("staged"), tone: "info", tip: say("Goes into the next commit") };
}

/** How many files have changed below a folder. */
function markOfFolder(files: Map<string, Change[]>): Mark {
    const counted = counts(files);
    return {
        text: format.number(files.size),
        tone: counted[0].tone,
        tip: counted.map(({ text }) => text).join("\n"),
    };
}

/** What is known of the folder itself. */
function markAbove(
    status: Status,
    files: Map<string, Change[]>,
    { isNew, work }: { isNew: boolean; work?: Work },
): Mark {
    const { branch, commit, upstream, ahead, behind } = status;
    const name = branch ?? short(commit ?? "");
    const arrows = [ahead > 0 && `↑${ahead}`, behind > 0 && `↓${behind}`].filter((arrow) => arrow !== false);
    const tips = [
        !branch && say("No branch is checked out"),
        !commit && say("There is no commit yet"),
        isNew && say("This folder is new: no commit has it yet"),
        ahead > 0 && say("{n} commits to push", { n: ahead }),
        behind > 0 && say("{n} commits to pull", { n: behind }),
        upstream && !ahead && !behind && say("As “{branch}” was at the last fetch", { branch: upstream }),
        branch && commit && !upstream && say("This branch follows none on a server"),
        ...counts(files).map(({ text }) => text),
    ];
    return {
        text: [work ? say(WORKING[work], { branch: name }) : name, ...arrows].join(" "),
        tone: work && "warn",
        tip: tips.filter((tip) => tip).join("\n"),
    };
}

/** How many of the `files` are in each group. One that is staged in part counts as changed. */
function counts(files: Map<string, Change[]>): { text: string; tone: Tone }[] {
    const each = [...files.values()].map((changes) => strongest(changes)[0].group);
    return GROUPS.map(({ group, tone, count }) => ({ n: each.filter((other) => other === group).length, tone, count }))
        .filter(({ n }) => n > 0)
        .map(({ n, tone, count }) => ({ text: say(count, { n }), tone }));
}

/** The changes of a file, with the one first that matters most. */
function strongest(changes: Change[]): Change[] {
    const rank = ({ group }: Change) => GROUPS.findIndex((each) => each.group === group);
    return changes.toSorted((a, b) => rank(a) - rank(b));
}
