// Tests what the plugin says when Git itself is the matter.

import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint, type Started } from "glint/test";
import plugin from "../main.ts";
import manifest from "../plugin.json" with { type: "json" };
import { makeRepository } from "./repository.ts";
import { ROOT, start } from "./start.ts";

const files = { [`${ROOT}\\`]: null };

test("without Git on the PC, the person reads where to get it", async () => {
    const glint = await startGlint({ plugin, manifest, files, programs: {} });
    await assert.rejects(glint.run("Commit…", ROOT), /^Error: Git isn't on this PC\. Get it from git-scm\.com$/);
});

test("what Git complains about is said in plain words", async () => {
    // Git 2.56 wrote the first three. The last one is of Git 2.11, which doesn't know this version of the status.
    const complaints: [string, RegExp][] = [
        ["fatal: not a git repository (or any of the parent directories): .git", /This is in no Git repository/],
        [
            "fatal: detected dubious ownership in repository at 'D:/Site'\nTo add an exception for this directory, call:\n\n\tgit config --global --add safe.directory D:/Site",
            /belongs to another account\. If you do, run: git config --global --add safe\.directory D:\/Site$/,
        ],
        [
            "fatal: Unable to create 'D:/Site/.git/index.lock': File exists.\n\nAnother git process seems to be running in this repository",
            /Try again when it is done\. If there is none, delete “D:\/Site\/\.git\/index\.lock”$/,
        ],
        ["fatal: something else\n", /^Error: something else$/],
    ];
    for (const [errors, said] of complaints) {
        const glint = await start(() => ({ errors, code: 128 }));
        await assert.rejects(glint.run("Commit…", ROOT), said);
    }
    const old = await start(() => ({ errors: "error: unknown option `porcelain=v2'\nusage: git status", code: 129 }));
    await assert.rejects(old.run("Commit…", ROOT), /This Git is too old/);
});

test("nothing that Git does here waits for an answer that nobody could give", async () => {
    const environments: Record<string, string>[] = [];
    const repository = makeRepository({ committed: { "a.txt": "a" }, folder: { "a.txt": "b" } });
    const glint = await start((args, about: Started) => {
        environments.push(about.env ?? {});
        return repository.git(args, about);
    });
    const page = await glint.run("Commit…", ROOT);
    await page.fill("title", "Go on");
    await page.press("Commit 1 file");
    assert.ok(environments.length > 10);
    for (const { GIT_TERMINAL_PROMPT, GIT_EDITOR, SSH_ASKPASS_REQUIRE } of environments) {
        assert.deepEqual([GIT_TERMINAL_PROMPT, GIT_EDITOR, SSH_ASKPASS_REQUIRE], ["0", ":", "force"]);
    }
});

test("the folder that Git keeps for itself has no files to commit", async () => {
    const glint = await start(() => "false\n\n");
    await assert.rejects(glint.run("Commit…", ROOT), /Here is only what Git itself keeps/);
});
