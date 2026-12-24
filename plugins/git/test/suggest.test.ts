// Tests what an agent sees of a commit on “Commit…”, and what becomes of the message that it suggests.

import assert from "node:assert/strict";
import { test } from "node:test";
import { makeRepository, type Files } from "./repository.ts";
import { ROOT, start, type Git } from "./start.ts";

const [COMMIT, TITLE, ASK] = ["Commit…", "What it does, in a line", "Ask Claude Code what to write"];
const committed = { "a.txt": "a", "b.txt": "b" };

/** An agent that does what this says. */
type Does = (call: (tool: string, input?: object) => Promise<{ text: string }>, wish: string) => Promise<string | void>;

/** Opens the page on these files, with an agent that does this. `differs` says what is different in each file. */
async function open(folder: Files, does: Does, differs: (path: string) => string = () => "@@ -1 +1 @@\n-a\n+a 2\n") {
    const repository = makeRepository({ committed, folder });
    const git: Git = (args, about) => {
        if (args[0] === "diff" || args[0] === "show") return differs(args.at(-1) ?? "");
        return repository.git(args, about);
    };
    const claude = {
        name: "Claude Code",
        async *does(wish: string, { call }: any) {
            const said = await does(call, wish);
            if (said) yield { says: said };
            return said ?? "";
        },
    };
    const glint = await start(git, { agents: { claude } });
    return { repository, glint, page: await glint.run(COMMIT, ROOT) };
}

test("an agent looks at what is ticked, and the message that it writes goes into the commit", async () => {
    let seen = "";
    const { repository, glint, page } = await open({ ...committed, "a.txt": "a 2", "new/c.txt": "c" }, async (call) => {
        ({ text: seen } = await call("look"));
        await call("write", { title: "Say more in a", more: "It was too short.\n" });
        return "Done.";
    });
    await page.press(ASK);
    assert.equal(
        seen,
        `The commit goes to the branch "main".

2 files go into it:
changed: a.txt
new: new/c.txt

The commits before it, the newest first:
Begin

What is different in a.txt:
@@ -1 +1 @@
-a
+a 2

What is different in new/c.txt:
@@ -1 +1 @@
-a
+a 2`,
    );
    assert.deepEqual([page.fields.title, page.fields.more], ["Say more in a", "It was too short."]);
    assert.deepEqual(page.texts, ["Open a file to see what is different in it"]);
    assert.equal(glint.agents.asked.length, 1);
    await page.press("Commit 2 files");
    assert.equal(repository.last()?.message, "Say more in a\n\nIt was too short.\n");
});

test("what the person had written is told to the agent, and comes back when they want it", async () => {
    const seen: string[] = [];
    const { page } = await open({ ...committed, "a.txt": "a 2" }, async (call) => {
        seen.push((await call("look")).text.split("\n\n").slice(2, 4).join("\n\n"));
        await call("write", { title: `Another one, ${seen.length}` });
    });
    const back = "Back to what was there";
    await page.fill(TITLE, "Fix #12");
    await page.press(ASK);
    assert.equal(page.fields.title, "Another one, 1");
    await page.press(ASK);
    assert.equal(page.fields.title, "Another one, 2");
    await page.press(back);
    assert.equal(page.fields.title, "Fix #12");
    assert.ok(!page.buttons.includes(back));
    assert.deepEqual(
        seen.map((text) => text.split("\n", 2)),
        [
            ["This stands on the page already. Keep what it says, and write it better:", "Fix #12"],
            ["An agent has suggested this before, and the person wants something else:", "Another one, 1"],
        ],
    );
});

test("where the agent writes nothing, the page has what it said", async () => {
    const said = ["I see no reason for this commit."];
    const { page } = await open({ ...committed, "a.txt": "a 2" }, async () => said.pop());
    await page.press(ASK);
    assert.equal(page.texts[0], "I see no reason for this commit.");
    await page.press(ASK);
    assert.equal(page.texts[0], "Claude Code has suggested nothing");
    assert.equal(page.fields.title, "");
});

test("an agent sees only what is ticked, and nothing of a file in which passwords are kept", async () => {
    const folder = { ...committed, "a.txt": "a 2", "b.txt": "b 2", ".env": "KEY=1" };
    const { glint, page } = await open(folder, async (call) => {
        const { text } = await call("look");
        assert.ok(text.includes("new: .env") && text.includes("What is different in .env:\nSuch a file can hold"));
        assert.ok(!text.includes("b.txt"));
        await assert.rejects(call("differences", { path: "b.txt" }), /"b.txt" doesn't go into the commit/);
        await assert.rejects(call("write", { title: "Two\nlines" }), /doesn't fit/);
        return "Seen";
    });
    await page.untick(1);
    await page.press(ASK);
    assert.equal(page.texts[0], "Seen");
    assert.deepEqual(Object.keys(glint.agents.tools), ["look", "differences", "write"]);
});

test("what is different in long files comes in parts, and what a program has written comes last", async () => {
    const many = Object.fromEntries(Array.from({ length: 60 }, (_, at) => [`src/${at}.ts`, "x"]));
    const lines = Array.from({ length: 2_000 }, (_, at) => `+${at} ${"ü".repeat(20)}`);
    const long = (path: string) => (path === "src/59.ts" ? "It is empty" : `@@ -0,0 +1,2000 @@\n${lines.join("\n")}\n`);
    const isRead: string[] = [];
    const { page } = await open(
        { ...committed, "package-lock.json": "{}", ...many },
        async (call) => {
            // Glint takes 60,000 bytes.
            const { text } = await call("look");
            const names = text.split("\n").filter((line) => line.startsWith("new: "));
            assert.deepEqual([names.length, names.at(-1)], [61, "new: package-lock.json"]);
            const [, from] = /… and more, from line (\d+) on/.exec(text) ?? [];
            assert.ok(Number(from) > 50);
            let at = 1;
            for (let isMore = true; isMore;) {
                const part = (await call("differences", { path: "src\\0.ts", from: at })).text.split("\n");
                isMore = part.at(-1)?.startsWith("… and more, from line ") ?? false;
                if (isMore) at = Number(/\d+/.exec(part.pop() ?? ""));
                isRead.push(...part);
            }
            const { text: end } = await call("differences", { path: "src/0.ts", from: 5_000 });
            assert.equal(end, "There is no more of it");
            return "Seen";
        },
        long,
    );
    await page.press("Ask Claude Code what to write");
    assert.equal(page.texts[0], "Seen");
    assert.deepEqual(isRead, ["@@ -0,0 +1,2000 @@", ...lines]);
});

test("for a change of the last commit, the agent hears what that has", async () => {
    const { page } = await open(committed, async (call) => {
        const { text } = await call("look");
        assert.match(text, /^This stands on the page already\..+:\nBegin$/m);
        assert.match(text, /^It takes the place of the last commit, which has this already:\n@@ -1 \+1 @@$/m);
        await call("write", { title: "Begin with two files" });
    });
    await page.fill("Change the last commit", true);
    await page.press(ASK);
    assert.equal(page.fields.title, "Begin with two files");
    await page.press("Back to what was there");
    assert.equal(page.fields.title, "Begin");
});

test("without an agent on the PC, nothing on the page speaks of one", async () => {
    const glint = await start(makeRepository({ committed, folder: { ...committed, "a.txt": "a 2" } }).git);
    const page = await glint.run(COMMIT, ROOT);
    assert.deepEqual(page.buttons, ["Commit 1 file"]);
});
