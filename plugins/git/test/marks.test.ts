// Tests the marks beside the names of files. What Git says here is what Git 2.56 wrote in repositories that were made for
// this. Only the hashes are shorter.

import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint, type Started } from "glint/test";
import plugin from "../main.ts";
import manifest from "../plugin.json" with { type: "json" };
import { answering, ended, inRepository, ROOT, start } from "./start.ts";

const CHANGED = "9c2a7090 9c2a7090";

/** What has changed in a folder called "src". */
const src = [
    "1 M. N... 100644 100644 100644 9c2a7090 91715608 src/deep/a.ts",
    `1 .M N... 100644 100644 100644 ${CHANGED} src/größe.ts`,
    "? src/deep/new.ts",
];

/** What Git answers where nothing is under way, and where the settings name no program. */
const quiet = {
    "rev-parse": inRepository,
    config: { code: 1 },
    "cat-file": (_: string[], { input = "" }: Started) => input.replaceAll("\n", " missing\n"),
};

const files = { [`${ROOT}\\src\\deep\\`]: null };

test("each file says what has changed, each folder how much, and above them stands the branch", async () => {
    const status = ended(
        "# branch.oid e8adcc235f337f4ec9b68550d925f9aa78f3b64d",
        "# branch.head main",
        `1 .M N... 100644 100644 100644 ${CHANGED} [ab].txt`,
        `1 .D N... 100644 100644 000000 ${CHANGED} gone.txt`,
        "1 MM N... 100644 100644 100644 9c2a7090 fbb793a5 in part.txt",
        `2 R. N... 100644 100644 100644 ${CHANGED} R100 it's new.txt`,
        "old name.txt",
        ...src,
        "? new.txt",
        "? مجلد/",
    );
    const glint = await start(answering({ ...quiet, status }));
    const { ".": above, src: folder, ...marks } = await glint.marks(ROOT);
    assert.deepEqual(marks, {
        "[ab].txt": { text: "changed", tone: "warn", tip: "Changed since the last commit" },
        "gone.txt": { text: "changed", tone: "warn", tip: "Changed since the last commit" },
        "in part.txt": { text: "changed", tone: "warn", tip: "Staged in part. The rest has changed since" },
        "it's new.txt": { text: "renamed", tone: "info", tip: "Staged. It was called “old name.txt”" },
        "new.txt": { text: "new", tone: "good", tip: "No commit has it yet" },
        مجلد: { text: "new", tone: "good", tip: "No commit has it yet" },
    });
    assert.deepEqual(folder, { text: "3", tone: "warn", tip: "1 changed\n1 staged\n1 new" });
    assert.equal(above.text, "main");
    assert.equal(above.tip, "This branch follows none on a server\n4 changed\n2 staged\n3 new");
});

test("in a folder of the repository, only what is in it is marked", async () => {
    const status = ended("# branch.oid e8adcc23", "# branch.head main", ...src);
    const glint = await start(answering({ ...quiet, status }), { files });
    const marks = await glint.marks(`${ROOT}\\src`);
    assert.deepEqual(Object.keys(marks).sort(), [".", "deep", "größe.ts"]);
    assert.deepEqual(marks.deep, { text: "2", tone: "info", tip: "1 staged\n1 new" });
});

test("in a new folder nothing is marked, and above it stands that it is new", async () => {
    const status = ended("# branch.oid e8adcc23", "# branch.head main", "? src/");
    const glint = await start(answering({ ...quiet, status }), { files });
    const marks = await glint.marks(`${ROOT}\\src\\deep`);
    assert.deepEqual(Object.keys(marks), ["."]);
    assert.match(marks["."].tip ?? "", /^This folder is new: no commit has it yet$/m);
});

test("above the files stands how many commits there are to push and to pull", async () => {
    const head = ["# branch.oid 096eb9ea", "# branch.head main", "# branch.upstream origin/main"];
    const glint = await start(answering({ ...quiet, status: ended(...head, "# branch.ab +2 -1") }));
    const { ".": above } = await glint.marks(ROOT);
    assert.deepEqual([above.text, above.tip], ["main ↑2 ↓1", "2 commits to push\n1 commit to pull"]);
});

test("above the files stands when a merge is under way, and each file in conflict says so", async () => {
    const status = ended(
        "# branch.oid 2b73ac47",
        "# branch.head main",
        "1 A. N... 000000 100644 100644 00000000 b6802534 from other.txt",
        "u UU N... 100644 100644 100644 100644 bab081fd 73608eb7 e966a2b2 both.txt",
        "u DU N... 100644 000000 100644 100644 587be6b4 00000000 b77b4eb1 deleted here.txt",
    );
    const heads = `REBASE_HEAD missing
e5c34d57727e3f6fabd1ac6737086b8eee22adc5 commit 217
CHERRY_PICK_HEAD missing
REVERT_HEAD missing
refs/bisect/bad missing
`;
    const glint = await start(answering({ ...quiet, status, "cat-file": heads }));
    const marks = await glint.marks(ROOT);
    assert.deepEqual([marks["."].text, marks["."].tone], ["main, merging", "warn"]);
    assert.deepEqual(marks["both.txt"], { text: "conflict", tone: "bad", tip: "In conflict: changed on both sides" });
    assert.equal(marks["deleted here.txt"].tip, "In conflict: deleted here, changed there");
});

test("without a branch, the ID of the commit stands above the files, and before the first commit the branch", async () => {
    const says = async (...status: string[]) => {
        const glint = await start(answering({ ...quiet, status: ended(...status) }));
        return (await glint.marks(ROOT))["."];
    };
    const detached = await says("# branch.oid 096eb9ea9925ee66c9075f9d6e7d0d4366b624c8", "# branch.head (detached)");
    assert.deepEqual([detached.text, detached.tip], ["096eb9e", "No branch is checked out"]);
    const empty = await says("# branch.oid (initial)", "# branch.head main");
    assert.deepEqual([empty.text, empty.tip], ["main", "There is no commit yet"]);
});

test("nothing is marked in a folder that is in no repository, or in one that Git doesn't trust", async () => {
    for (const errors of [
        "fatal: not a git repository (or any of the parent directories): .git",
        "fatal: detected dubious ownership in repository at 'D:/Site'",
        "fatal: this operation must be run in a work tree",
    ]) {
        const glint = await start(() => ({ errors, code: 128 }));
        assert.deepEqual([await glint.marks(ROOT), glint.log], [{}, []]);
    }
});

test("no program runs that a repository names in its own settings, as one from an archive could name anything", async () => {
    let settings: string[] = [];
    const git = (args: string[], { folder }: Started) => {
        // This is how Git 2.56 told of the filter of a repository, and of those that belong to Git itself.
        if (args.includes("config")) return ended("system", "filter.lfs.clean", "local", "filter.my own.clean");
        if (args.includes("rev-parse")) return inRepository(["rev-parse", "--show-prefix"], { folder } as Started);
        settings = args.filter((_, at) => args[at - 1] === "-c");
        return ended("# branch.oid 096eb9ea", "# branch.head main");
    };
    const glint = await startGlint({ plugin, manifest, files: { [`${ROOT}\\`]: null }, programs: { git } });
    assert.equal((await glint.marks(ROOT))["."].text, "main");
    const off = ["filter.my own.clean=", "filter.my own.process=", "filter.my own.required=false"];
    assert.deepEqual(
        settings.filter((setting) => /^(core\.fsmonitor|filter)/.test(setting)),
        ["core.fsmonitor=false", ...off],
    );
});
