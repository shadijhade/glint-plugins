// Tests “Put changes away…”: what goes into a stash, what stays, and how it comes back.

import assert from "node:assert/strict";
import { test } from "node:test";
import { makeRepository } from "./repository.ts";
import { ended, ROOT, start, type Git } from "./start.ts";

const PUT_AWAY = "Put changes away…";
const committed = { "a.txt": "a", "b.txt": "b", "src/größe.ts": "c" };
/** There is a file that is staged in part, one that is staged, a deleted one and two new ones. */
const staged = { ...committed, "a.txt": "a 2", "src/größe.ts": "c 2" };
const folder = { "a.txt": "a 3", "src/größe.ts": "c 2", "new/d.txt": "d", "new/“مرحبا”.txt": "e" };

test("what has changed is put away under a name, and comes back as it was, with what was staged of it", async () => {
    const repository = makeRepository({ committed, staged, folder });
    const glint = await start(repository.git);
    const page = await glint.run(PUT_AWAY, ROOT);
    const names = ["a.txt", "b.txt", "new\\“مرحبا”.txt", "new\\d.txt", "src\\größe.ts"];
    assert.deepEqual([page.title, page.rows.map(([name]) => name)], [PUT_AWAY.slice(0, -1), names]);
    await page.fill("Name", "Half of the parser");
    await page.press("Put 5 files away");
    assert.deepEqual([repository.folder, repository.staged()], [committed, committed]);
    assert.equal(page.texts[0], "“Half of the parser” is put away, and the files are as in the last commit");
    assert.deepEqual([page.title, page.rows[0][0]], ["What is put away", "Half of the parser"]);

    await page.open(0);
    assert.deepEqual([page.title, page.rows.length], ["Half of the parser", 5]);
    await page.press("Take it back");
    assert.deepEqual([repository.folder, repository.staged()], [folder, staged]);
    assert.equal(page.rows.length, 1);
});

test("before it is put away, a file that is gone shows what is lost, also when it was staged before that", async () => {
    const staged = { ...committed, "a.txt": "a 2", "new.txt": "n" };
    const repository = makeRepository({ committed, staged, folder: { "src/größe.ts": "c" } });
    const asked: string[] = [];
    const git: Git = (args, about) => {
        if (args[0] !== "diff") return repository.git(args, about);
        asked.push(args.slice(4).join(" "));
        // Git can't compare a file with what it has by a name when the file isn't there.
        if (!args.includes("--cached") && args[4] !== "HEAD") return { errors: "error: failed to stat", code: 128 };
        return "@@ -1 +0,0 @@\n-a\n";
    };
    const page = await (await start(git)).run(PUT_AWAY, ROOT);
    assert.deepEqual(
        page.rows.map(([name]) => name),
        ["a.txt", "b.txt", "new.txt"],
    );
    for (const row of [0, 1, 2]) {
        await page.tick(row);
        assert.equal(page.texts.at(-1), "```diff\n@@ -1 +0,0 @@\n-a\n```");
    }
    // What was staged of a new file goes into the stash.
    assert.deepEqual(asked, ["HEAD -- a.txt", "HEAD -- b.txt", "--cached -M -- new.txt"]);
});

test("only what was chosen is put away, and the rest stays as it is, staged or not", async () => {
    const repository = makeRepository({ committed, staged, folder });
    const glint = await start(repository.git, { files: { [`${ROOT}\\a.txt`]: "a 3", [`${ROOT}\\new\\d.txt`]: "d" } });
    const page = await glint.run(PUT_AWAY, `${ROOT}\\a.txt`, `${ROOT}\\new\\d.txt`);
    assert.equal(page.fields.Name, "a.txt, d.txt");
    await page.press("Put 2 files away");
    const { "new/d.txt": _, ...left } = folder;
    assert.deepEqual(repository.folder, { ...left, "a.txt": "a" });
    assert.deepEqual(repository.staged(), { ...staged, "a.txt": "a" });
    assert.equal(page.rows[0][0], "a.txt, d.txt");
});

test("a stash of very many files comes back, too, though Windows takes only so many names at once", async () => {
    const names = Array.from({ length: 900 }, (_, at) => `a file with a rather long name, number ${at}.txt`);
    const files = Object.fromEntries(names.map((name) => [name, "old"]));
    const changed = Object.fromEntries(names.map((name) => [name, "new"]));
    const repository = makeRepository({ committed: files, folder: changed });
    const git: Git = (args, about) => {
        assert.ok(args.join(" ").length < 32_000, "Windows takes no more than 32,767 characters");
        return repository.git(args, about);
    };
    const page = await (await start(git)).run(PUT_AWAY, ROOT);
    await page.press("Put 900 files away");
    assert.deepEqual(repository.folder, files);
    await page.open(0);
    await page.press("Take it back");
    assert.deepEqual(repository.folder, changed);
});

test("a stash that was dropped can be brought back", async () => {
    const repository = makeRepository({ committed, folder });
    const glint = await start(repository.git);
    const page = await glint.run(PUT_AWAY, ROOT);
    await page.press("Put 5 files away");
    await page.open(0);
    await page.press("Drop");
    assert.deepEqual(page.texts, ["“a.txt, b.txt, “مرحبا”.txt…” is dropped", "Nothing is put away"]);
    await page.press("Bring “a.txt, b.txt, “مرحبا”.txt…” back");
    assert.equal(page.rows.length, 1);
    await page.open(0);
    await page.press("Take it back");
    assert.deepEqual(repository.folder, folder);
});

test("a right click on a stash takes it back or drops it", async () => {
    const repository = makeRepository({ committed, folder });
    const page = await (await start(repository.git)).run(PUT_AWAY, ROOT);
    // One of the files is gone, so there is nothing to open or to show.
    const [a, , e, d, size] = ["a.txt", "b.txt", "new\\“مرحبا”.txt", "new\\d.txt", "src\\größe.ts"];
    const items = [a, undefined, e, d, size].map((path) => path && `${ROOT}\\${path}`);
    assert.deepEqual(page.list("table").items, items);
    await page.press("Put 5 files away");
    assert.deepEqual(page.menu(0), ["Take it back", "Drop"]);
    await page.choose("Take it back", 0);
    assert.deepEqual([repository.folder, page.rows.length], [folder, 1]);
    await page.choose("Drop", 0);
    assert.deepEqual(page.rows, []);
});

test("from what was put away before, a way leads back to what can be put away now", async () => {
    const repository = makeRepository({ committed, folder });
    const page = await (await start(repository.git)).run(PUT_AWAY, ROOT);
    await page.press("Put 5 files away");
    assert.deepEqual(page.buttons, []);
    repository.folder["b.txt"] = "b 2";

    const next = await (await start(repository.git)).run(PUT_AWAY, ROOT);
    await next.fill("Name", "The second one");
    await next.press("What was put away before");
    await next.press("Back");
    assert.deepEqual([next.title, next.fields.Name], ["Put changes away", "The second one"]);
    // What is done there doesn't take the way away, and the files are looked at anew.
    await next.press("What was put away before");
    await next.choose("Drop", 0);
    assert.deepEqual(next.buttons.slice(0, 1), ["Back"]);
    repository.folder["src/größe.ts"] = "c 2";
    await next.press("Back");
    assert.deepEqual(
        next.rows.map(([name]) => name),
        ["b.txt", "src\\größe.ts"],
    );
});

test("nothing is taken back while one of its files has other changes, and the page names that file", async () => {
    const repository = makeRepository({ committed, folder });
    const glint = await start(repository.git);
    const page = await glint.run(PUT_AWAY, ROOT);
    await page.press("Put 5 files away");
    for (const path of ["src/größe.ts", "new/d.txt"]) {
        const before = repository.folder[path];
        repository.folder[path] = "other";
        await page.open(0);
        await page.press("Take it back");
        const name = path.split("/")[1];
        assert.equal(page.texts[0], `“${name}” has changes now that no commit has. Commit them or put them away first`);
        if (before) repository.folder[path] = before;
        else delete repository.folder[path];
        assert.deepEqual(repository.folder, committed);
    }
});

test("where nothing has changed, there is what was put away before, also by other programs", async () => {
    const repository = makeRepository({ committed, folder: committed });
    // Git 2.56 wrote this. The first one got no name, and in the second there was a new file, which has a commit of its own.
    const stashes = ended(
        ...["4c5d6e", "1790763200", "WIP on main: e633ad2 Begin", "e633ad 9a8b7c"],
        ...["1a2b3c", "1790759600", "On main: Half an idea: with a colon", "e633ad 7f6e5d 5d4c3b"],
    );
    const git: Git = (args, about) => (args.join(" ").startsWith("stash list") ? stashes : repository.git(args, about));
    const page = await (await start(git)).run(PUT_AWAY, ROOT);
    assert.equal(page.texts[0], "Nothing has changed here since the last commit");
    assert.deepEqual(page.rows, [
        ["e633ad2 Begin", { date: 1790763200000 }],
        ["Half an idea: with a colon", { date: 1790759600000 }],
    ]);
});

test("when Git can't change a file, the page says that all is in the stash", async () => {
    const repository = makeRepository({ committed, folder });
    // A program had the file open. Git 2.56 ended with the code 255 then.
    const errors = "error: unable to unlink old 'a.txt': Invalid argument";
    const git: Git = (args, about) => (args[0] === "restore" ? { errors, code: 255 } : repository.git(args, about));
    const page = await (await start(git)).run(PUT_AWAY, ROOT);
    await page.fill("Name", "All");
    await page.press("Put 5 files away");
    assert.deepEqual(page.texts, [
        "“All” is put away, but Git couldn't change some of the files. A program may have them open",
        `\`\`\`\n${errors}\n\`\`\``,
    ]);
    assert.deepEqual(page.rows[0][0], "All");
});

test("a repository without a commit has nothing that the files could go back to", async () => {
    const glint = await start(makeRepository({ folder }).git);
    await assert.rejects(glint.run(PUT_AWAY, ROOT), /Nothing can be put away before there is a commit/);
});
