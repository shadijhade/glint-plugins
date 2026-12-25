// Tests how Git is asked about a project, and how its answers are read.

import assert from "node:assert/strict";
import { test } from "node:test";
import { type Started } from "glint/test";
import { cells, ON_MAIN, start, type Repository } from "./start.ts";

/** What stands on the page for a repository, and what Git was asked for that. */
async function shown(repository: Repository) {
    const calls: string[][] = [];
    const page = await (await start({ files: {}, repositories: { shop: repository }, calls })).place("Projects");
    const [[branch, changes, toPush]] = cells(page, "Branch", "Changes", "To push");
    return { branch, changes, toPush, calls };
}

test("a file with another name is one change, though Git writes two names for it", async () => {
    const status = [
        ...ON_MAIN,
        "2 R. N... 100644 100644 100644 13f22b8b 13f22b8b R100 new name.txt",
        // This one is called as the entry of a file that Git doesn't know.
        "? old name.txt",
        "u UU N... 100644 100644 100644 100644 13f22b8b 13f22b8b 13f22b8b both.txt",
        "? # odd.txt",
    ];
    assert.equal((await shown({ status })).changes, 3);
});

test("before its first commit, a repository has nothing to push", async () => {
    const status = ["# branch.oid (initial)", "# branch.head main", "1 A. N... 000000 100644 100644 0000 9c59 a.txt"];
    const { branch, changes, toPush, calls } = await shown({ status });
    assert.deepEqual([branch, changes, toPush], ["main", 1, null]);
    // There is no HEAD, and Git would fail for that.
    assert.ok(!calls.flat().includes("HEAD"));
});

test("on a new branch without a commit, what the other branches have to push still counts", async () => {
    const { branch, toPush, calls } = await shown({
        status: ["# branch.oid (initial)", "# branch.head pages"],
        ahead: 4,
    });
    assert.deepEqual([branch, toPush], ["pages", 4]);
    assert.ok(!calls.flat().includes("HEAD"));
});

test("a server counts only when the repository itself has it, not the person's settings for all of them", async () => {
    const none = { chip: "no server", tone: "bad" };
    for (const [scope, toPush] of Object.entries({ system: none, global: none, local: 5, worktree: 5 })) {
        assert.deepEqual((await shown({ settings: [scope, "remote.origin.url"], ahead: 5 })).toPush, toPush);
    }
});

test("no program is run that a repository names in its settings", async () => {
    const settings = ["system", "filter.lfs.clean", "local", "filter.a b.clean", "worktree", "filter.x.process"];
    const { calls } = await shown({ settings });
    const asked = calls.filter((args) => !args.includes("--version"));
    assert.ok(asked.length > 1 && asked.every((args) => args.includes("core.fsmonitor=false")));
    const status = asked.find((args) => args.includes("status")) ?? [];
    const off = status.filter((_, at) => status[at - 1] === "-c").slice(1);
    // Those that the person has set up themselves stay as they are.
    assert.deepEqual(off, [
        "filter.a b.clean=",
        "filter.a b.required=false",
        "filter.x.process=",
        "filter.x.required=false",
    ]);
});

test("a repository is left alone whose filter can't be turned off", async () => {
    const { branch, calls } = await shown({ settings: ["local", "filter.a=b.clean"] });
    assert.deepEqual(branch, { chip: "Git can't read it", tone: "warn" });
    assert.ok(!calls.some((args) => args.includes("status")));
});

test("whoever looks at projects doesn't hinder Git, and is never asked for a password", async () => {
    const seen = new Set<string>();
    const git = (args: string[], { folder, env = {} }: Started) => {
        if (folder) seen.add([env.GIT_OPTIONAL_LOCKS, env.GIT_TERMINAL_PROMPT, env.LC_ALL].join(" "));
        return args.includes("status") ? ON_MAIN.map((line) => `${line}\0`).join("") : "";
    };
    await (await start({ files: {}, repositories: { shop: {} }, programs: { git } })).place("Projects");
    assert.deepEqual([...seen], ["0 0 C"]);
});
