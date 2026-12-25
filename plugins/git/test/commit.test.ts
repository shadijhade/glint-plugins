// Tests “Commit…”: what goes into a commit, and what stays as it was.

import assert from "node:assert/strict";
import { test } from "node:test";
import { type Started } from "glint/test";
import { makeRepository } from "./repository.ts";
import { answering, ended, inRepository, ROOT, start, type Git } from "./start.ts";

const COMMIT = "Commit…";
const TITLE = "What it does, in a line";
const committed = { "a.txt": "a", "b.txt": "b", "src/größe.ts": "c" };

test("when nothing is staged, all that has changed is ticked and goes into the commit", async () => {
    const folder = {
        "a.txt": "a 2",
        "src/größe.ts": "c 2",
        "new folder/“مرحبا”.txt": "d",
        "new folder/deep/e.txt": "e",
    };
    const repository = makeRepository({ committed, folder });
    const glint = await start(repository.git);
    const page = await glint.run(COMMIT, ROOT);
    assert.equal(page.title, "Commit to “main”");
    assert.deepEqual(page.rows, [
        ["a.txt", { chip: "changed", tone: "warn" }],
        ["b.txt", { chip: "deleted", tone: "bad" }],
        ["src\\größe.ts", { chip: "changed", tone: "warn" }],
        ["new folder\\ (2 files)", { chip: "new", tone: "good" }],
    ]);
    await page.fill(TITLE, "Go on");
    await page.fill("More about it", "In two lines,\nas it should be");
    await page.press("Commit 5 files");
    assert.equal(repository.last()?.message, "Go on\n\nIn two lines,\nas it should be\n");
    assert.deepEqual([repository.last()?.files, repository.staged()], [folder, folder]);
    assert.deepEqual([page.isOpen, page.notices], [false, ["“Go on” is committed"]]);
});

test("when something is staged, only that is ticked, and the rest stays as it is", async () => {
    const staged = { ...committed, "a.txt": "a 2" };
    const repository = makeRepository({ committed, staged, folder: { ...staged, "b.txt": "b 2", "d.txt": "d" } });
    const glint = await start(repository.git);
    const page = await glint.run(COMMIT, ROOT);
    assert.deepEqual([page.rows.length, page.ticked], [3, { table: [0] }]);
    await page.fill(TITLE, "One of them");
    await page.press("Commit 1 file");
    assert.deepEqual([repository.last()?.files, repository.staged()], [staged, staged]);
    assert.deepEqual(repository.folder, { ...staged, "b.txt": "b 2", "d.txt": "d" });
});

test("what the person ticks right before they press the button goes into the commit, too", async () => {
    const staged = { ...committed, "a.txt": "a 2" };
    const folder = { ...staged, "b.txt": "b 2" };
    const repository = makeRepository({ committed, staged, folder });
    const glint = await start(repository.git);
    const page = await glint.run(COMMIT, ROOT);
    await page.fill(TITLE, "Both of them");
    const ticking = page.tick(1);
    // Glint does that when a button is pressed meanwhile.
    page.stop();
    await page.press("Commit 1 file");
    await ticking;
    assert.deepEqual(repository.last()?.files, folder);
});

test("of a file that is staged in part, the commit gets that part, and the page says that there is more", async () => {
    const staged = { ...committed, "a.txt": "a 2" };
    const repository = makeRepository({ committed, staged, folder: { ...committed, "a.txt": "a 3", "b.txt": "b 2" } });
    const glint = await start(repository.git);
    const page = await glint.run(COMMIT, ROOT);
    assert.match(page.texts[0], /^1 file is staged in part\./);
    await page.fill(TITLE, "The first half, and another file");
    await page.tick(2);
    await page.press("Commit 2 files");
    assert.deepEqual(repository.last()?.files, { ...staged, "b.txt": "b 2" });
    assert.deepEqual(repository.staged(), { ...staged, "b.txt": "b 2" });
    assert.equal(repository.folder["a.txt"], "a 3");
});

test("the commit gets all of a file when the part that isn't staged is ticked, too", async () => {
    const folder = { ...committed, "a.txt": "a 3" };
    const repository = makeRepository({ committed, staged: { ...committed, "a.txt": "a 2" }, folder });
    const glint = await start(repository.git);
    const page = await glint.run(COMMIT, ROOT);
    await page.fill(TITLE, "All of it");
    await page.tick(1);
    await page.press("Commit 1 file");
    assert.deepEqual([repository.last()?.files, repository.staged()], [folder, folder]);
});

test("what is staged elsewhere stays staged, and isn't in the commit", async () => {
    const staged = { ...committed, "a.txt": "a 2" };
    const folder = { ...staged, "b.txt": "b 2", "src/größe.ts": "c 2" };
    const repository = makeRepository({ committed, staged, folder });
    const glint = await start(repository.git, { files: { [`${ROOT}\\b.txt`]: "b 2", [`${ROOT}\\a.txt`]: "a 2" } });
    const page = await glint.run(COMMIT, `${ROOT}\\b.txt`);
    assert.deepEqual(page.rows, [["b.txt", { chip: "changed", tone: "warn" }]]);
    await page.fill(TITLE, "Only this one");
    await page.press("Commit 1 file");
    assert.deepEqual(repository.last()?.files, { ...committed, "b.txt": "b 2" });
    assert.deepEqual(repository.staged(), { ...staged, "b.txt": "b 2" });
    assert.deepEqual(repository.folder, folder);
});

test("a file that Git keeps can be committed, also when Git ignores the folder that it is in", async () => {
    const committed = { "dist/app.js": "a", "dist/old.js": "b", "b.txt": "b" };
    const folder = { "dist/app.js": "a 2", "b.txt": "b 2" };
    const repository = makeRepository({ committed, folder, ignored: ["dist/"] });
    const glint = await start(repository.git);
    const page = await glint.run(COMMIT, ROOT);
    await page.fill(TITLE, "All of them");
    await page.press("Commit 3 files");
    assert.deepEqual([repository.last()?.files, repository.staged()], [folder, folder]);
});

test("in a folder, what has changed elsewhere can be ticked only when the person wants all of the repository", async () => {
    const folder = { ...committed, "a.txt": "a 2", "src/größe.ts": "c 2" };
    const glint = await start(makeRepository({ committed, folder }).git, { files: { [`${ROOT}\\src\\`]: null } });
    const page = await glint.run(COMMIT, `${ROOT}\\src`);
    assert.deepEqual(
        page.rows.map(([name]) => name),
        ["src\\größe.ts"],
    );
    await page.fill("All of the repository", true);
    assert.deepEqual(
        page.rows.map(([name]) => name),
        ["a.txt", "src\\größe.ts"],
    );
    assert.ok(page.buttons.includes("Commit 2 files"));
});

test("a new folder can be opened, and one of its files committed alone", async () => {
    const staged = { ...committed, "a.txt": "a 2" };
    const repository = makeRepository({ committed, staged, folder: { ...staged, "new/d.txt": "d", "new/e.txt": "e" } });
    const glint = await start(repository.git);
    const page = await glint.run(COMMIT, ROOT);
    await page.open(1);
    assert.deepEqual(
        page.rows.map(([name]) => name),
        ["a.txt", "new\\d.txt", "new\\e.txt"],
    );
    await page.tick(2);
    await page.fill(TITLE, "One of the new ones");
    await page.press("Commit 2 files");
    assert.deepEqual(repository.last()?.files, { ...staged, "new/e.txt": "e" });
});

test("a new folder with more files than a function takes as arguments can be opened, and stays open", async () => {
    const names = Array.from({ length: 130_000 }, (_, at) => `parts/${at}.js\0`);
    const answers = {
        "rev-parse": inRepository,
        status: ended("# branch.oid 5f0c2f2f", "# branch.head main", "? parts/"),
        "ls-files": names.join(""),
        "cat-file": (_: string[], { input = "" }: Started) => input.replaceAll("\n", " missing\n"),
        ...{ remote: "", "for-each-ref": "" },
    };
    const page = await (await start(answering(answers))).run(COMMIT, ROOT);
    assert.deepEqual(page.rows[0][0], "parts\\ (130,000 files)");
    await page.open(0);
    assert.equal(page.rows.length, 5_000);
    await page.fill(TITLE, "All of them");
    // Another branch is checked out meanwhile, so all is listed anew.
    answers.status = answers.status.replace("main", "idea");
    await page.press("Commit 130,000 files");
    assert.deepEqual([page.title, page.rows[0][0]], ["Commit to “idea”", "parts\\0.js"]);
});

test("a right click on a change puts it away, and nothing else, and what is written stays", async () => {
    const staged = { ...committed, "a.txt": "a 2" };
    const folder = { ...staged, "a.txt": "a 3", "b.txt": "b 2", "new/d.txt": "d" };
    const repository = makeRepository({ committed, staged, folder });
    const page = await (await start(repository.git)).run(COMMIT, ROOT);
    await page.fill(TITLE, "Only this");
    const [history, away] = ["Show its history", "Put it away"];
    // No commit has the new folder.
    assert.deepEqual(
        page.rows.map(([name], row) => [name, ...page.menu(row)]),
        [
            ["a.txt", history, away],
            ["a.txt", history, away],
            ["b.txt", history, away],
            ["new\\ (1 file)", away],
        ],
    );
    assert.deepEqual(page.list("table").items.at(-1), `${ROOT}\\new`);
    // What is staged of a file is put away with the rest of it.
    await page.choose(away, 0);
    assert.equal(
        page.texts[0],
        "“a.txt” is as in the last commit now. “Put changes away…” can bring back what had changed",
    );
    await page.choose(away, 1);
    assert.deepEqual(repository.folder, { ...committed, "b.txt": "b 2" });
    assert.deepEqual([page.rows.length, page.fields.title], [1, "Only this"]);
});

test("the history of a file that is to be committed is there, also under the name that the last commit has", async () => {
    const asked: string[][] = [];
    const answers = {
        "rev-parse": inRepository,
        status: ended(
            ...["# branch.oid 5f0c2f2f", "# branch.head main"],
            ...["2 R. N... 100644 100644 100644 4cb29ea3 4cb29ea3 R100 new.txt", "old.txt"],
            "1 A. N... 000000 100644 100644 00000000 f04eb265 more.txt",
            "1 .D N... 100644 100644 000000 4cb29ea3 4cb29ea3 gone.txt",
        ),
        log: (args: string[]) => (
            asked.push(args),
            ended("\x014cb29ea3", "Ada", "1790000000", "Begin\n", "\nA", "old.txt")
        ),
        "cat-file": (_: string[], { input = "" }: Started) => input.replaceAll("\n", " missing\n"),
        ...{ remote: "", "for-each-ref": "" },
    };
    const page = await (await start(answering(answers))).run(COMMIT, ROOT);
    await page.fill(TITLE, "Another name");
    const menus = page.rows.map(([name], row) => [name, page.menu(row)[0]]);
    assert.deepEqual(menus, [
        ["new.txt (was old.txt)", "Show its history"],
        ["more.txt", "Put it away"],
        ["gone.txt", "Show its history"],
    ]);
    assert.deepEqual(page.list("table").items, [`${ROOT}\\new.txt`, `${ROOT}\\more.txt`, undefined]);
    await page.choose("Show its history", 0);
    assert.deepEqual([page.title, asked.at(-1)?.at(-1)], ["History of “old.txt”", "old.txt"]);
    await page.press("Back");
    assert.equal(page.fields.title, "Another name");
});

test("a file that is opened shows what is different in it", async () => {
    const glint = await start(makeRepository({ committed, folder: { ...committed, "a.txt": "a 2" } }).git);
    const page = await glint.run(COMMIT, ROOT);
    await page.open(0);
    assert.equal(page.texts.at(-1), "```diff\n@@ -1 +1 @@\n-before\n+after\n```");
});

test("when a hook refuses the commit, the page has what it said, and all is staged as it was", async () => {
    const staged = { ...committed, "a.txt": "a 2" };
    const folder = { "a.txt": "a 3", "src/größe.ts": "c 2", "d.txt": "d" };
    const repository = makeRepository({ committed, staged, folder, hook: () => "a.txt: line 3 is too long" });
    const glint = await start(repository.git);
    const page = await glint.run(COMMIT, ROOT);
    await page.fill(TITLE, "Too much");
    await page.tick(1, 2, 3, 4);
    await page.press("Commit 4 files");
    assert.deepEqual(page.texts.slice(0, 2), [
        "Git or one of its hooks refused the commit",
        "```\na.txt: line 3 is too long\n```",
    ]);
    assert.deepEqual([repository.last()?.message, repository.staged(), repository.folder], ["Begin\n", staged, folder]);
    assert.deepEqual([page.fields.title, page.ticked], ["Too much", { table: [0, 1, 2, 3, 4] }]);
});

test("what a hook changes in a commit is staged, too, and else the next commit would take it back", async () => {
    const staged = { ...committed, "a.txt": "a 2" };
    const repository = makeRepository({
        committed,
        staged,
        folder: { ...staged, "b.txt": "b 2" },
        hook: (files) => void Object.assign(files, { "list.txt": "a, b, größe" }),
    });
    const glint = await start(repository.git, { files: { [`${ROOT}\\b.txt`]: "b 2" } });
    const page = await glint.run(COMMIT, `${ROOT}\\b.txt`);
    await page.fill(TITLE, "With a list");
    await page.press("Commit 1 file");
    assert.deepEqual(repository.last()?.files, { ...committed, "b.txt": "b 2", "list.txt": "a, b, größe" });
    assert.deepEqual(repository.staged(), { ...staged, "b.txt": "b 2", "list.txt": "a, b, größe" });
});

test("the last commit can be changed, and what the person had written comes back when they don't want that", async () => {
    const repository = makeRepository({ committed, folder: { ...committed, "a.txt": "a 2" } });
    const glint = await start(repository.git);
    const page = await glint.run(COMMIT, ROOT);
    await page.fill(TITLE, "Something else");
    await page.fill("Change the last commit", true);
    assert.equal(page.fields.title, "Begin");
    await page.fill("Change the last commit", false);
    assert.equal(page.fields.title, "Something else");
    await page.fill("Change the last commit", true);
    await page.press("Change the last commit");
    const last = repository.last();
    assert.deepEqual([last?.message, last?.parents, last?.files["a.txt"]], ["Begin\n", [], "a 2"]);
});

test("the first commit of a repository can be made", async () => {
    const repository = makeRepository({ folder: { "a.txt": "a" } });
    const glint = await start(repository.git);
    const page = await glint.run(COMMIT, ROOT);
    await page.fill(TITLE, "Begin");
    await page.press("Commit 1 file");
    assert.deepEqual([repository.last()?.files, repository.staged()], [{ "a.txt": "a" }, { "a.txt": "a" }]);
});

test("before the first commit, no file has a history, and none can be put away", async () => {
    // It has changed since it was staged.
    const repository = makeRepository({ staged: { "a.txt": "a" }, folder: { "a.txt": "a 2" } });
    const page = await (await start(repository.git)).run(COMMIT, ROOT);
    assert.deepEqual(
        page.rows.map(([, change], row) => [change.chip, page.menu(row)]),
        [
            ["new", []],
            ["changed", []],
        ],
    );
});

test("there is no commit without a message, and none when what was ticked isn't there any more", async () => {
    const repository = makeRepository({ committed, folder: { ...committed, "d.txt": "d", "e.txt": "e" } });
    const glint = await start(repository.git);
    const page = await glint.run(COMMIT, ROOT);
    await assert.rejects(page.press("Commit 2 files"), /Write in a line what the commit does/);
    await page.fill(TITLE, "Two files");
    delete repository.folder["d.txt"];
    await page.press("Commit 2 files");
    assert.equal(page.texts[0], "The repository has changed since, so there is no commit yet. Look at it again");
    assert.equal(repository.last()?.message, "Begin\n");
});

test("a commit goes only into the branch that the page names", async () => {
    const repository = makeRepository({ committed, folder: { ...committed, "a.txt": "a 2" } });
    let branch = "main";
    const glint = await start((args, about) => {
        const said = repository.git(args, about);
        return typeof said === "string" ? said.replace("branch.head main", `branch.head ${branch}`) : said;
    });
    const page = await glint.run(COMMIT, ROOT);
    await page.fill(TITLE, "For the main one");
    branch = "idea";
    await page.press("Commit 1 file");
    assert.deepEqual([page.title, repository.last()?.message], ["Commit to “idea”", "Begin\n"]);
    await page.press("Commit 1 file");
    assert.deepEqual(page.notices, ["“For the main one” is committed"]);
});

test("the last commit isn't changed when there is a newer one since, or when a server has it by now", async () => {
    const folder = { ...committed, "a.txt": "a 2", "b.txt": "b 2" };
    const repository = makeRepository({ committed, folder });
    let servers = "";
    const git: Git = (args, about) => (args[0] === "for-each-ref" ? servers : repository.git(args, about));
    const [a, b] = [`${ROOT}\\a.txt`, `${ROOT}\\b.txt`];
    const glint = await start(git, { files: { [a]: "a 2", [b]: "b 2" } });
    const page = await glint.run(COMMIT, a);
    await page.fill(TITLE, "Mine");
    await page.fill("Change the last commit", true);
    const other = await glint.run(COMMIT, b);
    await other.fill(TITLE, "Another one");
    await other.press("Commit 1 file");
    await page.press("Change the last commit");
    assert.deepEqual([repository.last()?.message, page.fields.title], ["Another one\n", "Mine"]);

    await page.fill("Change the last commit", true);
    servers = "refs/remotes/origin/main\n";
    await page.press("Change the last commit");
    assert.deepEqual([repository.last()?.message, page.fields.title], ["Another one\n", "Mine"]);
    await page.press("Commit 1 file");
    assert.deepEqual([repository.last()?.message, repository.last()?.files], ["Mine\n", folder]);
});

test("where nothing has changed, the page says so", async () => {
    const glint = await start(makeRepository({ committed, folder: committed }).git);
    const page = await glint.run(COMMIT, ROOT);
    assert.deepEqual(page.texts, ["Nothing has changed here since the last commit"]);
});

test("when the person stops the push, the page has the commit behind it", async () => {
    const repository = makeRepository({ committed, folder: { ...committed, "a.txt": "a 2" } });
    const glint = await start((args, about) => {
        if (args[0] === "remote") return "origin\n";
        if (args[0] !== "aloud") return repository.git(args, about);
        page.stop();
    });
    const page = await glint.run(COMMIT, ROOT);
    await page.fill(TITLE, "For all");
    await page.press("Commit and push");
    assert.equal(repository.last()?.message, "For all\n");
    assert.deepEqual([page.texts[0], page.fields.title, page.rows], ["“For all” is committed", "", []]);
});

test("a commit can be pushed at once, and when the server has more commits, the page says what to do", async () => {
    const repository = makeRepository({ committed, folder: { ...committed, "a.txt": "a 2" } });
    const pushes: string[][] = [];
    // This is how Git 2.56 said it.
    const rejected = `To D:/server.git
 ! [rejected]        HEAD -> main (fetch first)
error: failed to push some refs to 'D:/server.git'
hint: Updates were rejected because the remote contains work that you do not have locally.`;
    const glint = await start((args, about) => {
        if (args[0] === "remote") return "origin\n";
        if (args[0] !== "aloud") return repository.git(args, about);
        pushes.push(args.slice(1));
        return pushes.length > 1 ? "" : { text: rejected, code: 1 };
    });
    const page = await glint.run(COMMIT, ROOT);
    await page.fill(TITLE, "For all");
    await page.press("Commit and push");
    assert.deepEqual(page.texts.slice(0, 2), [
        "“For all” is committed",
        "The server has commits that aren't here. Pull them first, in “Branches…”, and then push again",
    ]);
    assert.deepEqual(pushes, [["push", "--progress", "--set-upstream", "--", "origin", "HEAD"]]);

    repository.folder["b.txt"] = "b 2";
    const again = await glint.run(COMMIT, ROOT);
    await again.fill(TITLE, "This too");
    await again.press("Commit and push");
    assert.deepEqual(again.notices, ["“This too” is committed", "“main” is pushed"]);
});
