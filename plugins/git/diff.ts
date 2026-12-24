// Shows what is different between two states of a file: its lines, or a picture before and after.

import { Refused, itemAt, ui, type Content, type Seen } from "glint";
import { git } from "./git.ts";
import { linesOf } from "./lines.ts";
import { type Changed } from "./log.ts";
import { onDisk, type Repository } from "./repository.ts";
import { type Change } from "./status.ts";
import { say } from "./words.ts";

/** A state of a file: what Git keeps by this name, as "HEAD:folder/a.png", or what is in the folder now. */
type State = { kept: string } | { file: string };

/** Two states of a file. It is new without the first, gone without the second, and in conflict without both of them. */
export interface Comparison {
    path: string;
    /** The command of Git's that says what is different, and what it gets. */
    asks: readonly string[];
    before?: State;
    after?: State;
}

/** A page shows the first 64,000 characters, each of which has up to four bytes. */
const MOST_BYTES = 256 << 10;

/** The files that Glint draws from their bytes. */
const PICTURE = /\.(png|jpe?g|gif|webp|bmp|svg)$/i;

/** What is different in a file that the status lists. */
export function ofChange({ group, kind, path, from }: Change): Comparison {
    const paths = from ? [from, path] : [path];
    if (group === "conflict") return ofConflict(kind, path);
    if (group === "new") {
        return { path, asks: ["diff", "--no-index", "--", "/dev/null", path], after: { file: path } };
    }
    if (group === "staged") {
        return {
            path,
            asks: ["diff", "--cached", "-M", "--", ...paths],
            before: kind === "new" ? undefined : { kept: `HEAD:${from ?? path}` },
            after: kind === "deleted" ? undefined : { kept: `:${path}` },
        };
    }
    return {
        path,
        asks: ["diff", "-M", "--", ...paths],
        before: { kept: `:${from ?? path}` },
        after: kind === "deleted" ? undefined : { file: path },
    };
}

/** What is different in a file in conflict. Git compares it with both sides at once where both of them have it. */
function ofConflict(kind: string, path: string): Comparison {
    if (kind === "new here" || kind === "new there") return ofChange({ group: "new", kind, path });
    if (!kind.includes("deleted")) return { path, asks: ["diff", "-M", "--", path] };
    // This is how it was before one of them changed it and the other deleted it.
    return { path, asks: ["diff", "--base", "--", path], before: { kept: `:1:${path}` }, after: { file: path } };
}

/** What is different in a changed file since the last commit, whether that is staged or not. */
export function sinceLast(change: Change, isGone = false): Comparison {
    const { group, kind, path, from = path } = change;
    if (group === "conflict") return ofChange(change);
    // One that was staged as new isn't in the last commit either. When it is gone, what was staged is still there.
    if (kind === "new") return ofChange(isGone ? change : { group: "new", kind, path });
    // Git can't compare a file that isn't there with what it has by a name.
    if (isGone) return { path, asks: ["diff", "HEAD", "--", from], before: { kept: `HEAD:${from}` } };
    return sinceCommit("HEAD", from, path);
}

/** What is different in a file from one commit to another. Without a commit `before`, all that is there is new. */
export function betweenCommits(before: string | undefined, after: string, { kind, path, from }: Changed): Comparison {
    const paths = from ? [from, path] : [path];
    return {
        path,
        asks: before ? ["diff", "-M", before, after, "--", ...paths] : ["show", "--format=", after, "--", ...paths],
        before: before && kind !== "new" ? { kept: `${before}:${from ?? path}` } : undefined,
        after: kind === "deleted" ? undefined : { kept: `${after}:${path}` },
    };
}

/** What is different in the file at `path` since a commit, in which it had the path `then`. */
export function sinceCommit(commit: string, then: string, path: string): Comparison {
    const kept = `${commit}:${then}`;
    return { path, asks: ["diff", kept, "--", path], before: { kept }, after: { file: path } };
}

/** What Git says is different, line by line and up to about so many bytes. It begins with the names of the files. */
export function readDifferences(
    { root }: Repository,
    [command, ...rest]: readonly string[],
    most = MOST_BYTES,
): Promise<string[]> {
    const plain = ["--no-color", "--no-ext-diff", "--submodule=short"];
    // The code is 1 when a file is compared with nothing.
    return linesOf(root, [command, ...plain, ...rest], { codes: [0, 1], most });
}

/** Shows what is different, for a page. */
export async function showDifferences(repository: Repository, comparison: Comparison): Promise<Content> {
    const { path, asks, before, after } = comparison;
    const lines = await readDifferences(repository, asks);
    const pictures = PICTURE.test(path) && (await picturesOf(repository, comparison));
    const start = lines.findIndex((line) => line.startsWith("@@"));
    if (start >= 0) {
        const changed = lines.slice(start);
        return [
            pictures,
            haveOtherEnds(changed) && ui.note(say("Only the ends of lines are different: spaces, or line breaks")),
            ui.code(changed.join("\n"), "diff"),
        ];
    }
    if (lines.some((line) => line.startsWith("Binary files "))) {
        return pictures || ui.note(say("It isn't a text that Git can read line by line"));
    }
    // Of a file in conflict, Git leaves out what is as on one of the sides.
    if (!before && !after) return ui.note(say("All that is in it comes from one side or the other"));
    return ui.note(before ? say("No line in it is different") : say("It is empty"));
}

/** Whether each run of old lines is followed by new ones that look the same. */
function haveOtherEnds(changed: string[]): boolean {
    const runs = changed.join("\n").match(/(?:^[-+\\].*\n?)+/gm) ?? [];
    return runs.every((run) => {
        const lines = run.split("\n");
        const [old, now] = ["-", "+"].map((sign) =>
            lines.filter((line) => line.startsWith(sign)).map((line) => line.slice(1).trimEnd()),
        );
        return old.length > 0 && old.join("\n") === now.join("\n");
    });
}

/** The picture before and after, or the one that there is. */
async function picturesOf(repository: Repository, { path, before, after }: Comparison): Promise<Content> {
    let was: Seen | undefined;
    let is: Seen | undefined;
    try {
        [was, is] = await Promise.all([before && read(repository, before), after && read(repository, after)]);
    } catch (error) {
        // The page can show more than what the person chose, and there the plugin may not look.
        if (error instanceof Refused) return undefined;
        throw error;
    }
    if (was && is) return ui.compare(was, is, say("“{path}” before and after", { path }));
    const only = was ?? is;
    return only && ui.picture(only, path);
}

async function read(repository: Repository, state: State): Promise<Seen | undefined> {
    if ("file" in state) return (await itemAt(onDisk(repository, state.file))) ?? undefined;
    const { bytes } = await git(repository.root, ["cat-file", "--filters", state.kept]);
    return bytes;
}
