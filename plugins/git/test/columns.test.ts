// Tests the columns "Last commit" and "Changed by".

import assert from "node:assert/strict";
import { test } from "node:test";
import { answering, ended, inRepository, ROOT, start, type Git } from "./start.ts";

const DAY = 86_400;
const START = 1_790_000_000;
const names = ["a.txt", "docs", "new.txt", "old.txt"];
const files = Object.fromEntries(names.map((name) => [`${ROOT}\\${name}`, name === "docs" ? null : name]));

/** What Git 2.56 said of a repository with three commits. */
const log = ended(
    ...["\x01Ada Müller", String(START + 2 * DAY), "\na.txt"],
    ...["\x01Bea", String(START + DAY), "\ndocs/größe.txt", "docs/it's new.txt"],
    ...["\x01Ada Müller", String(START), "\na.txt", "docs/größe.txt", "old.txt"],
);

const answers = { "rev-parse": inRepository, "ls-tree": ended("a.txt", "docs", "old.txt"), log };

test("each file and folder has the date of the last commit that changed it, and who made that", async () => {
    const glint = await start(answering(answers), { files });
    const found = await Promise.all(names.map((name) => glint.columns(`${ROOT}\\${name}`)));
    const at = (days: number) => ({ date: (START + days * DAY) * 1000 });
    assert.deepEqual(found, [
        { "Last commit": at(2), "Changed by": "Ada Müller" },
        { "Last commit": at(1), "Changed by": "Bea" },
        { "Last commit": null, "Changed by": null },
        { "Last commit": at(0), "Changed by": "Ada Müller" },
    ]);
});

test("the history of a folder is read once, and again after the next commit", async () => {
    let head = "0f2e9a0f";
    let logs = 0;
    const git: Git = answering({
        ...answers,
        "rev-parse": () => `${head}\n`,
        log() {
            logs += 1;
            return log;
        },
    });
    const folder = "D:\\Other";
    const glint = await start(git, { files: { [`${folder}\\a.txt`]: "a", [`${folder}\\old.txt`]: "o" } });
    await glint.columns(`${folder}\\a.txt`);
    await glint.columns(`${folder}\\old.txt`);
    assert.equal(logs, 1);
    head = "59800ece";
    await glint.columns(`${folder}\\a.txt`);
    assert.equal(logs, 2);
});

test("in a folder that is in no repository, or in one without a commit, the columns are empty", async () => {
    for (const code of [1, 128]) {
        const glint = await start(() => ({ code, errors: "" }), { files });
        assert.deepEqual(await glint.columns(`${ROOT}\\a.txt`), { "Last commit": null, "Changed by": null });
        assert.deepEqual(glint.log, []);
    }
});
