// A Git that keeps a small repository in memory, for the tests of what changes one. It has the commands that the plugin
// runs for that, as far as the plugin needs each of them. A file is a text here.

import { type Started, type Written } from "glint/test";
import { ended, inRepository, type Git } from "./start.ts";

/** The texts of files, by their paths. */
export type Files = Record<string, string>;

export interface Commit {
    message: string;
    files: Files;
    parents: string[];
}

/** What a hook does with the files of a commit before it is made. What it says is why it refuses them. */
type Hook = (files: Files) => string | void;

interface State {
    /** The texts and commits, by their hashes. */
    objects: Map<string, string | Commit>;
    /** The hash of the last commit. Before the first one it is empty. */
    head: string;
    folder: Files;
    /** What is staged, by the name of the index that has it. That of the repository's own is empty. */
    indexes: Map<string, Files>;
    stashes: { hash: string; note: string }[];
    hook?: Hook;
}

export interface Repository {
    git: Git;
    folder: Files;
    /** All the files that the next commit would have. */
    staged(): Files;
    /** The last commit. */
    last(): Commit | undefined;
}

/** Makes one that has a commit of these files, unless there are none. */
export function makeRepository({
    committed,
    staged = committed ?? {},
    folder,
    hook,
}: {
    committed?: Files;
    staged?: Files;
    folder: Files;
    hook?: Hook;
}): Repository {
    const indexes = new Map([["", { ...staged }]]);
    const state: State = { objects: new Map(), head: "", folder: { ...folder }, indexes, stashes: [], hook };
    if (committed) state.head = keep(state, { message: "Begin\n", files: { ...committed }, parents: [] });
    return {
        git(args, about) {
            const [command, ...rest] = args;
            if (!Object.hasOwn(COMMANDS, command)) throw new Error(`There is no “git ${args.join(" ")}” in memory`);
            return COMMANDS[command](state, rest, about);
        },
        folder: state.folder,
        staged: () => indexOf(state),
        last: () => commitAt(state, "HEAD"),
    };
}

const COMMANDS: Record<string, (state: State, args: string[], about: Started) => Written> = {
    add: (state, _, about) => take(pathsIn(about), state.folder, indexOf(state, about)),
    "cat-file": (_state, _args, { input = "" }) => input.replaceAll("\n", " missing\n"),
    commit(state, args, about) {
        const files = indexOf(state, about);
        const refusal = state.hook?.(files);
        if (refusal) return { errors: refusal, code: 1 };
        const parents = args.includes("--amend") ? (commitAt(state, "HEAD")?.parents ?? []) : [state.head];
        state.head = keep(state, { message: `${about.input?.trim()}\n`, files: { ...files }, parents });
    },
    "commit-tree"(state, args, { input = "" }) {
        const parents = args.filter((_, at) => args[at - 1] === "-p");
        const files = filesAt(state, args.at(-1));
        return keep(state, {
            message: input,
            files,
            parents: parents.map((name) => (name === "HEAD" ? state.head : name)),
        });
    },
    diff: () => "@@ -1 +1 @@\n-before\n+after\n",
    "diff-index": (state, args) => ended(...changedIn(filesAt(state, args.at(-1)), indexOf(state))),
    "diff-tree"(state, args) {
        const before = args.includes("--root") ? {} : filesAt(state, args.at(-2));
        const after = filesAt(state, args.at(-1));
        const paths = changedIn(before, after);
        if (args.includes("--name-only")) return ended(...paths);
        return ended(...paths.flatMap((path) => [rawOf(state, before[path], after[path]), path]));
    },
    "for-each-ref": () => "",
    log: (state) => commitAt(state, "HEAD")?.message,
    "ls-files": (state, args) => ended(...(args.includes("--others") ? unknownIn(state) : Object.keys(indexOf(state)))),
    "read-tree"(state, args, { env = {} }) {
        const output = args.find((arg) => arg.startsWith("--index-output="))?.slice("--index-output=".length);
        state.indexes.set(output ?? env.GIT_INDEX_FILE, args.includes("HEAD") ? { ...filesAt(state, "HEAD") } : {});
    },
    remote: () => "",
    reset: (state, _, about) => take(pathsIn(about), filesAt(state, "HEAD"), indexOf(state)),
    restore(state, _, about) {
        take(pathsIn(about), filesAt(state, "HEAD"), indexOf(state));
        take(pathsIn(about), filesAt(state, "HEAD"), state.folder);
    },
    "rev-parse"(state, args, about) {
        if (args.includes("--git-path")) return ".git/glint-index\nsha1\n";
        if (args.includes("--verify")) return { text: state.head, code: state.head ? 0 : 1 };
        return inRepository(["rev-parse", ...args], about);
    },
    stash: (state, [what, ...args]) => STASH[what](state, args),
    status: (state) => statusOf(state),
    "update-index"(state, _, about) {
        for (const line of pathsIn(about)) {
            const [entry, path] = line.split("\t");
            const text = state.objects.get(entry.split(" ")[1]);
            take([path], typeof text === "string" ? { [path]: text } : {}, indexOf(state, about));
        }
    },
    "write-tree": (state, _, about) => keep(state, { message: "", files: { ...indexOf(state, about) }, parents: [] }),
};

const STASH: Record<string, (state: State, args: string[]) => Written> = {
    apply(state, [hash]) {
        const before = filesAt(state, commitAt(state, hash)?.parents[0]);
        const after = filesAt(state, hash);
        const paths = changedIn(before, after);
        take(paths, after, state.folder);
        // Git stages the files that are new.
        take(
            paths.filter((path) => !(path in before)),
            after,
            indexOf(state),
        );
    },
    drop: ({ stashes }, [name]) => void stashes.splice(Number(/\d+/.exec(name)), 1),
    list(state) {
        const words = state.stashes.map(({ hash, note }) => {
            return [hash, "1790000000", note, commitAt(state, hash)?.parents.join(" ") ?? ""];
        });
        return ended(...words.flat());
    },
    store: ({ stashes }, [, note, hash]) => void stashes.unshift({ hash, note }),
};

function indexOf({ indexes }: State, { env = {} }: Partial<Started> = {}): Files {
    return indexes.get(env.GIT_INDEX_FILE ?? "") ?? {};
}

function pathsIn({ input = "" }: Started): string[] {
    return input.split("\0").filter((path) => path);
}

/** Has the files at the `paths` be in one place as they are in another. */
function take(paths: string[], from: Files, to: Files): void {
    for (const path of paths) {
        if (path in from) to[path] = from[path];
        else delete to[path];
    }
}

/** Keeps a text or a commit, and gives its hash. */
function keep({ objects }: State, object: string | Commit): string {
    const [known] = [...objects].find(([, other]) => other === object) ?? [];
    const hash = known ?? (objects.size + 1).toString(16).padStart(40, "0");
    objects.set(hash, object);
    return hash;
}

function commitAt({ objects, head }: State, name = ""): Commit | undefined {
    const object = objects.get(name === "HEAD" ? head : name);
    return typeof object === "object" ? object : undefined;
}

function filesAt(state: State, name?: string): Files {
    return commitAt(state, name)?.files ?? {};
}

function changedIn(before: Files, after: Files): string[] {
    const paths = new Set([...Object.keys(before), ...Object.keys(after)]);
    return [...paths].filter((path) => before[path] !== after[path]).sort();
}

function unknownIn(state: State): string[] {
    const index = indexOf(state);
    return Object.keys(state.folder).filter((path) => !(path in index));
}

/** ":100644 100644 3f2a1c… 8d1e2b… M" */
function rawOf(state: State, before: string | undefined, after: string | undefined): string {
    const [old, now] = [before, after].map((text) => entryOf(state, text));
    return `:${old.mode} ${now.mode} ${old.hash} ${now.hash} ${letterOf(before, after)}`;
}

function entryOf(state: State, text: string | undefined): { mode: string; hash: string } {
    return text === undefined ? { mode: "000000", hash: "0".repeat(40) } : { mode: "100644", hash: keep(state, text) };
}

function letterOf(before: string | undefined, after: string | undefined): string {
    if (before === after) return ".";
    if (before === undefined) return "A";
    return after === undefined ? "D" : "M";
}

/** What `git status --porcelain=v2 -z --branch` says. */
function statusOf(state: State): string {
    const { head, folder } = state;
    const [before, index] = [filesAt(state, "HEAD"), indexOf(state)];
    const lines = [`# branch.oid ${head || "(initial)"}`, "# branch.head main"];
    for (const path of new Set([...Object.keys(before), ...Object.keys(index)])) {
        const letters =
            letterOf(before[path], index[path]) + (path in index ? letterOf(index[path], folder[path]) : ".");
        if (letters === "..") continue;
        const [old, staged, now] = [before[path], index[path], folder[path]].map((text) => entryOf(state, text));
        lines.push(`1 ${letters} N... ${old.mode} ${staged.mode} ${now.mode} ${old.hash} ${staged.hash} ${path}`);
    }
    // Of a folder in which all is new, it says only the name.
    const isKnown = (path: string) => Object.keys(index).some((other) => other.startsWith(path));
    const names = unknownIn(state).map((path) => {
        const folders = [...path.matchAll(/\//g)].map(({ index }) => path.slice(0, index + 1));
        return folders.find((folder) => !isKnown(folder)) ?? path;
    });
    return ended(...lines, ...[...new Set(names)].map((name) => `? ${name}`));
}
