// Tests “What changed…”, and how what is different in a file is shown.

import assert from "node:assert/strict";
import { test } from "node:test";
import { type Written } from "glint/test";
import { answering, ended, inRepository, ROOT, start, type Git } from "./start.ts";

const CHANGES = "What changed…";
const FILE = `${ROOT}\\a.txt`;

/** What `git status` says of files that have these letters: what is staged of each, and what has changed since. */
function statusOf(letters: Record<string, string>): string {
    const lines = Object.entries(letters).map(([path, both]) =>
        both === "?" ? `? ${path}` : `1 ${both} N... 100644 100644 100644 9c2a7090 fbb793a5 ${path}`,
    );
    return ended("# branch.oid 096eb9ea", "# branch.head main", ...lines);
}

/** Git with files that have changed, and what it says of them. Those that it keeps are in "kept". */
function git(status: string, diff: Written | Git, kept = "a.txt\0", others: Record<string, Written | Git> = {}): Git {
    return answering({ "rev-parse": inRepository, status, "ls-files": kept, diff, ...others });
}

const files = { [FILE]: "three\n" };

test("of a file that is staged in part, one sees all, what is staged, or what isn't", async () => {
    const said: Record<string, string> = {
        "HEAD:a.txt -- a.txt": "@@ -1 +1 @@\n-one\n+three\n",
        "--cached -M -- a.txt": "@@ -1 +1 @@\n-one\n+two\n",
        "-M -- a.txt": "@@ -1 +1 @@\n-two\n+three\n",
    };
    const answer = (args: string[]) => said[args.slice(4).join(" ")];
    const glint = await start(git(statusOf({ "a.txt": "MM" }), answer), { files });
    const page = await glint.run(CHANGES, FILE);
    assert.equal(page.title, "Changes in “a.txt”");
    const shown = () => page.texts.at(-1)?.split("\n").slice(2, 4);
    assert.deepEqual(shown(), ["-one", "+three"]);
    await page.fill("Show", "staged");
    assert.deepEqual(shown(), ["-one", "+two"]);
    await page.fill("Show", "changed");
    assert.deepEqual(shown(), ["-two", "+three"]);
});

test("of a file that was taken out of the index and is still there, all is what isn't staged", async () => {
    const asked: string[] = [];
    const diff: Git = (args) => {
        asked.push(args.slice(4).join(" "));
        return { text: "@@ @@\n+one\n", code: args.includes("--no-index") ? 1 : 0 };
    };
    const listed: Git = (args) => (args.includes("--others") ? "a.txt\0part/b.txt\0" : "");
    // Of a folder that has nothing in the index any more, the status has only the folder.
    const status = statusOf({ "a.txt": "D.", "part/b.txt": "D." }) + ended("? a.txt", "? part/");
    for (const path of ["a.txt", "part/b.txt"]) {
        const file = `${ROOT}\\${path.replace("/", "\\")}`;
        const glint = await start(git(status, diff, "", { "ls-files": listed }), { files: { [file]: "one\n" } });
        const page = await glint.run(CHANGES, file);
        asked.length = 0;
        for (const part of ["changed", "staged", "all"]) await page.fill("Show", part);
        assert.deepEqual(asked, [
            `--no-index -- /dev/null ${path}`,
            `--cached -M -- ${path}`,
            `HEAD:${path} -- ${path}`,
        ]);
    }
});

test("of several files, the page has what happened to each, and shows the one that is picked", async () => {
    const names = ["a.txt", "b.txt", "new.txt", "ignored.txt"];
    const status = statusOf({ "a.txt": "MM", "new.txt": "?" });
    const glint = await start(
        // The code is 1 when Git compares a new file with nothing.
        git(
            status,
            (args) => ({ text: `@@ @@\n+${args.at(-1)}\n`, code: args.includes("--no-index") ? 1 : 0 }),
            "a.txt\0b.txt\0",
        ),
        { files: Object.fromEntries(names.map((name) => [`${ROOT}\\${name}`, name])) },
    );
    const page = await glint.run(CHANGES, ...names.map((name) => `${ROOT}\\${name}`));
    assert.equal(page.title, "Changes in 4 files");
    assert.deepEqual(page.rows, [
        ["a.txt", { chip: "staged in part", tone: "warn" }],
        ["b.txt", "unchanged"],
        ["new.txt", { chip: "new", tone: "good" }],
        ["ignored.txt", "ignored"],
    ]);
    const texts = [];
    for (const row of [1, 2, 3]) {
        await page.tick(row);
        texts.push(page.texts.at(-1));
    }
    assert.deepEqual(texts, [
        "It is as it was in the last commit",
        "```diff\n@@ @@\n+new.txt\n```",
        "Git ignores it, so no commit has it",
    ]);
});

test("before the first commit there is no history, neither of one file nor of several", async () => {
    const other = `${ROOT}\\b.txt`;
    const status = statusOf({ "a.txt": "A.", "b.txt": "AM" }).replace("096eb9ea", "(initial)");
    const said = git(status, { text: "@@ -0,0 +1 @@\n+three\n", code: 1 }, "a.txt\0b.txt\0");
    const glint = await start(said, { files: { ...files, [other]: "four\n" } });
    const page = await glint.run(CHANGES, FILE, other);
    assert.deepEqual([page.menu(0), page.menu(1), page.buttons], [[], [], []]);
    assert.equal(page.texts.at(-1), "```diff\n@@ -0,0 +1 @@\n+three\n```");
});

test("in a new folder, a file that Git ignores isn't called new", async () => {
    const [text, log] = [`${ROOT}\\part\\a.txt`, `${ROOT}\\part\\a.log`];
    const listed: Git = (args) => (args.includes("--exclude-standard") ? "part/a.txt\0" : "");
    const said = git(statusOf({ "part/": "?" }), "", "", { "ls-files": listed });
    const page = await (await start(said, { files: { [text]: "a", [log]: "b" } })).run(CHANGES, text, log);
    assert.deepEqual(page.rows, [
        ["a.txt", { chip: "new", tone: "good" }],
        ["a.log", "ignored"],
    ]);
    await page.tick(1);
    assert.equal(page.texts.at(-1), "Git ignores it, so no commit has it");
});

test("when only the ends of lines are different, the page says so, as nobody would see it", async () => {
    const says = async (diff: string) => {
        const glint = await start(git(statusOf({ "a.txt": ".M" }), diff), { files });
        return (await glint.run(CHANGES, FILE)).texts[0];
    };
    const note = "Only the ends of lines are different: spaces, or line breaks";
    assert.equal(await says("@@ -1,2 +1,2 @@\n-one\n-two\n+one\r\n+two\r\n"), note);
    assert.equal(await says("@@ -1 +1 @@\n-one\n\\ No newline at end of file\n+one\n"), note);
    assert.notEqual(await says("@@ -1,2 +1,2 @@\n-one\n-two\n+one\r\n+2\r\n"), note);
    assert.notEqual(await says("@@ -1 +1,2 @@\n one\n+\n"), note);
});

test("a text that went from the encoding of Western Europe to UTF-8 can be read on both sides", async () => {
    // Git gives the bytes as they are in the files.
    const old = Uint8Array.of(0x2d, 0x47, 0x72, 0xf6, 0xdf, 0x65, 0x0a);
    const diff = new Uint8Array(await new Blob(["@@ -1 +1 @@\n", old, "+Größe\n"]).arrayBuffer());
    const glint = await start(git(statusOf({ "a.txt": ".M" }), diff), { files });
    const page = await glint.run(CHANGES, FILE);
    assert.equal(page.texts.at(-1), "```diff\n@@ -1 +1 @@\n-Größe\n+Größe\n```");
});

test("a picture is shown before and after, and of another file that is no text the page says so", async () => {
    const picture = `${ROOT}\\Lake.png`;
    const diff: Git = (args) => `index 1..2 100644\nBinary files a/${args.at(-1)} and b/${args.at(-1)} differ\n`;
    const kept: string[] = [];
    const others = { "cat-file": (args: string[]) => (kept.push(args.at(-1) ?? ""), "a picture") };
    const status = statusOf({ "Lake.png": ".M", "a.txt": ".M" });
    const glint = await start(git(status, diff, "a.txt\0Lake.png\0", others), {
        files: { ...files, [picture]: { width: 800, height: 600 } },
    });
    const page = await glint.run(CHANGES, picture, FILE);
    assert.ok(page.blocks.some((block) => "compare" in block));
    assert.deepEqual(kept, ["HEAD:Lake.png"]);
    await page.tick(1);
    assert.deepEqual(page.texts, ["It isn't a text that Git can read line by line"]);
});

test("a very large difference is cut, and one without a line says that there is none", async () => {
    const much = `@@ -0,0 +1,200000 @@\n${"+0123456789\n".repeat(200_000)}`;
    const large = await start(git(statusOf({ "a.txt": ".M" }), much), { files });
    const { texts } = await large.run(CHANGES, FILE);
    assert.ok((texts.at(-1) ?? "").length < 70_000);
    const nothing = await start(git(statusOf({ "a.txt": ".M" }), ""), { files });
    assert.deepEqual((await nothing.run(CHANGES, FILE)).texts, ["No line in it is different"]);
});

test("what is different in a file in conflict is shown also when one side deleted it, or it is resolved", async () => {
    // Git 2.56 said this. By the name alone it gives only “* Unmerged path a.txt” where a side hasn't the file.
    const [changed, all] = ["@@ -1 +1 @@\n-before\n+after\n", "@@ -0,0 +1 @@\n+after\n"];
    const answer: Git = (args) => {
        if (args.includes("--no-index")) return { text: all, code: 1 };
        if (args.includes("--base")) return `* Unmerged path a.txt\n${changed}`;
        // The file was resolved: each of its lines is as on one of the sides.
        return letters === "UU" ? "diff --cc a.txt\nindex d584456,d7dd9fa..0000000\n" : "* Unmerged path a.txt\n";
    };
    const shown: Record<string, string> = {
        UD: `\`\`\`diff\n${changed}\`\`\``,
        DU: `\`\`\`diff\n${changed}\`\`\``,
        AU: `\`\`\`diff\n${all}\`\`\``,
        UA: `\`\`\`diff\n${all}\`\`\``,
        UU: "All that is in it comes from one side or the other",
    };
    let letters = "";
    for (letters of Object.keys(shown)) {
        const line = `u ${letters} N... 100644 100644 100644 100644 9f5ea0d2 2b6c1f55 8a1218a1 a.txt`;
        const page = await (await start(git(ended("# branch.head main", line), answer), { files })).run(CHANGES, FILE);
        assert.equal(page.texts.at(-1), shown[letters]);
    }
});

test("files of two repositories can't be looked at together", async () => {
    const other = "D:\\Other\\b.txt";
    const glint = await start(answering({ "rev-parse": "true\n\n" }), { files: { ...files, [other]: "b" } });
    await assert.rejects(glint.run(CHANGES, FILE, other), /Choose files of one repository/);
});
