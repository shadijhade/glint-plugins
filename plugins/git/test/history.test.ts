// Tests “History…” and the page of a commit. Git 2.56 said all this of a repository with three commits, of which the second
// gave a file another name.

import assert from "node:assert/strict";
import { test } from "node:test";
import { type Written } from "glint/test";
import { answering, ended, inRepository, ROOT, start, type Git } from "./start.ts";

const LAST = "e0d6b85daf5585475b935398161b1684acdccaa0";
const RENAMED = "59800ece60da16b840cc761b30fdc4ff200490a0";
const FIRST = "0f2e9a0f4dbad9d9d94d35887209562f909c4f10";
const DAY = 86_400;
const START = 1_790_000_000;

const SINCE = "What has changed since";

const file = `${ROOT}\\docs\\it's new.txt`;
const files = { [file]: "one\n2\nthree\n" };

const renamed = [RENAMED, "Bea", String(START + DAY), "Rename it\n\nIt has a better name now.\n"];
const first = [FIRST, "Ada Müller", String(START), "Begin\n"];
const all = ended(LAST, "Ada Müller", String(START + 2 * DAY), "Something else\n", ...renamed, ...first);
const ofFile = ended(
    ...[`\x01${renamed[0]}`, ...renamed.slice(1), "\nR071", "docs/größe.txt", "docs/it's new.txt"],
    ...[`\x01${first[0]}`, ...first.slice(1), "\nA", "docs/größe.txt"],
);
/** Each commit by itself, and its files. */
const commits: Record<string, string> = {
    [RENAMED]: ended(RENAMED, FIRST, "tag: v1", "bea@example.com", "Bea", renamed[2], ...renamed.slice(1)),
    [FIRST]: ended(FIRST, "", "", "ada@example.com", "Ada Müller", first[2], ...first.slice(1)),
};
const filesOf: Record<string, string> = {
    [RENAMED]: ended(
        ":100644 100644 4cb29ea38f70d7c61b2a3a25b02e3bdf44905402 f04eb265ebd74fba2cddf0a6adf2a6a7f81c87aa R071",
        ...["docs/größe.txt", "docs/it's new.txt"],
        ...["1\t1\t", "docs/größe.txt", "docs/it's new.txt"],
    ),
    [FIRST]: ended(
        ":000000 100644 0000000000000000000000000000000000000000 78981922613b2afb6025042ff6bd878ac1994e85 A",
        "a.txt",
        ":000000 100644 0000000000000000000000000000000000000000 4cb29ea38f70d7c61b2a3a25b02e3bdf44905402 A",
        "docs/größe.txt",
        "1\t0\ta.txt",
        "3\t0\tdocs/größe.txt",
    ),
};
const difference = `diff --git a/docs/größe.txt b/docs/it's new.txt
similarity index 71%
rename from docs/größe.txt
rename to docs/it's new.txt
index 4cb29ea..f04eb26 100644
--- a/docs/größe.txt
+++ b/docs/it's new.txt
@@ -1,3 +1,3 @@
 one
-two
+2
 three
`;

/** Git with that repository, and with other answers where a test needs them. */
function git(others: Record<string, Written | Git> = {}): Git {
    return answering({
        "rev-parse": inRepository,
        log(args) {
            if (args.includes("-1")) return commits[args.at(-2) ?? ""];
            return args.includes("--follow") ? ofFile : all;
        },
        "diff-tree": (args) => filesOf[args.at(-1) ?? ""],
        "ls-files": ended("a.txt", "docs/it's new.txt"),
        diff: difference,
        show: "",
        ...others,
    });
}

test("the history of a folder has who made each commit, when and why", async () => {
    const glint = await start(git());
    const page = await glint.run("History…", ROOT);
    assert.equal(page.title, "History of “Site”");
    assert.deepEqual(page.rows, [
        ["Something else", "Ada Müller", { date: (START + 2 * DAY) * 1000 }, "e0d6b85"],
        ["Rename it", "Bea", { date: (START + DAY) * 1000 }, "59800ec"],
        ["Begin", "Ada Müller", { date: START * 1000 }, "0f2e9a0"],
    ]);
});

test("the history of many files is asked for with more names than fit into the arguments of a command", async () => {
    const names = Array.from({ length: 900 }, (_, at) => `a file with a rather long name, number ${at}.txt`);
    const paths = names.map((name) => `${ROOT}\\${name}`);
    let asked: string | undefined;
    const log: Git = (args, { input }) => {
        assert.ok(args.join(" ").length < 32_000, "Windows takes no more than 32,767 characters");
        asked = input;
        return all;
    };
    const glint = await start(git({ log }), { files: Object.fromEntries(paths.map((path) => [path, ""])) });
    const page = await glint.run("History…", ...paths);
    assert.deepEqual([page.title, page.rows.length], ["History of 900 items", 3]);
    assert.equal(asked, ["HEAD", "--", ...names, ""].join("\n"));
});

test("commits are found by words of the whole message, by a name or by an ID", async () => {
    const glint = await start(git());
    const page = await glint.run("History…", ROOT);
    for (const [text, title] of [
        ["BETTER name", "Rename it"],
        [" bea ", "Rename it"],
        ["0F2E", "Begin"],
    ]) {
        await page.fill("Filter", text);
        assert.deepEqual(
            page.rows.map(([name]) => name),
            [title],
        );
    }
    await page.fill("Filter", "nothing has this");
    assert.deepEqual(page.rows, []);
});

test("the history of a file goes on under the names that it had before", async () => {
    const glint = await start(git(), { files });
    const page = await glint.run("History…", file);
    assert.deepEqual(
        page.rows.map((row) => [row[0], row.at(-1)]),
        [
            ["Rename it", "docs\\it's new.txt"],
            ["Begin", "docs\\größe.txt"],
        ],
    );
});

test("a commit shows its message, its files and what it changed in them", async () => {
    const glint = await start(git());
    const page = await glint.run("History…", ROOT);
    await page.open(1);
    assert.equal(page.title, "Commit 59800ec");
    assert.deepEqual(page.texts.slice(0, 2), ["**Rename it**", "```\nIt has a better name now.\n```"]);
    assert.deepEqual(page.facts, {
        By: "Bea (bea@example.com)",
        When: { date: (START + DAY) * 1000 },
        "Branches and tags": "v1",
        ID: { code: RENAMED },
    });
    const change = { chip: "renamed", tone: "info" };
    assert.deepEqual(page.rows, [["docs\\it's new.txt (was docs\\größe.txt)", change, 1, 1]]);
    assert.equal(page.texts.at(-1), "```diff\n@@ -1,3 +1,3 @@\n one\n-two\n+2\n three\n```");
    await page.press("Back");
    await page.open(2);
    await page.open(1);
    assert.deepEqual([page.title, page.ticked], ["Commit 0f2e9a0", { table: [1] }]);
    await page.press("Copy its ID");
    assert.deepEqual(glint.copied, [FIRST]);
    await page.press("Back");
    assert.equal(page.rows.length, 3);
});

test("a right click on a commit copies its ID, and one on a file of it leads to the history of that", async () => {
    const glint = await start(git());
    const page = await glint.run("History…", ROOT);
    assert.deepEqual(page.menu(1), ["Copy its ID"]);
    await page.choose("Copy its ID", 1);
    assert.deepEqual(glint.copied, [RENAMED]);

    await page.open(2);
    // The second file has another name by now.
    assert.deepEqual(page.list("table").items, [`${ROOT}\\a.txt`, undefined]);
    assert.deepEqual([page.menu(0), page.menu(1)], [["Show its history", SINCE], ["Show its history"]]);
    await page.choose(SINCE, 0);
    assert.equal(page.title, "“a.txt” since 0f2e9a0");
    await page.press("Back");
    await page.choose("Show its history", 1);
    assert.equal(page.title, "History of “größe.txt”");
    // Nothing can be written beside a file that the person hasn't chosen, or have changed since in one that is gone.
    assert.deepEqual(page.menu(0), ["Copy its ID"]);
    await page.open(0);
    assert.deepEqual([page.title, page.buttons], ["Commit 59800ec", ["Back", "Copy its ID"]]);
    await page.press("Back");
    await page.press("Back");
    assert.equal(page.title, "Commit 0f2e9a0");
});

test("a file can be saved as it was in a commit, or compared with that, without a look at the commit", async () => {
    const asked: string[][] = [];
    const glint = await start(git({ "cat-file": "one\n", diff: (args) => (asked.push(args), difference) }), { files });
    const page = await glint.run("History…", file);
    assert.deepEqual(page.menu(1), ["Save it as it was then", SINCE, "Copy its ID"]);
    await page.choose("Save it as it was then", 1);
    assert.equal(glint.text(`${ROOT}\\docs\\it's new (0f2e9a0).txt`), "one\n");
    await page.choose(SINCE, 1);
    assert.equal(page.title, "“it's new.txt” since 0f2e9a0");
    assert.deepEqual(asked.at(-1)?.slice(4), [`${FIRST}:docs/größe.txt`, "--", "docs/it's new.txt"]);
    await page.press("Back");
    assert.equal(page.title, "History of “it's new.txt”");
});

test("a file can be saved beside itself as it was in a commit, byte by byte and from under the name it had", async () => {
    // This is "Größe" in the encoding of Western Europe, and the end of a line on Windows.
    const then = Uint8Array.of(0x47, 0x72, 0xf6, 0xdf, 0x65, 0x0d, 0x0a);
    const asked: string[][] = [];
    const glint = await start(git({ "cat-file": (args) => (asked.push(args), then) }), { files });
    const page = await glint.run("History…", file);
    await page.open(1);
    // The commit has two files, and this is about one of them.
    assert.deepEqual([page.title, page.ticked], ["Commit 0f2e9a0", { table: [1] }]);
    await page.press("Save it as it was then");
    assert.deepEqual(asked, [["cat-file", "--filters", `${FIRST}:docs/größe.txt`]]);
    assert.deepEqual(page.notices, ["“it's new (0f2e9a0).txt” is saved"]);
    assert.deepEqual(glint.bytes(`${ROOT}\\docs\\it's new (0f2e9a0).txt`), then);
    assert.equal(glint.text(file), files[file]);
});

test("a commit of a file's history shows what has changed in the file since", async () => {
    const asked: string[][] = [];
    const glint = await start(git({ diff: (args) => (asked.push(args), difference) }), { files });
    const page = await glint.run("History…", file);
    await page.open(1);
    await page.press("What has changed since");
    assert.equal(page.title, "“it's new.txt” since 0f2e9a0");
    assert.deepEqual(asked.at(-1)?.slice(4), [`${FIRST}:docs/größe.txt`, "--", "docs/it's new.txt"]);
    await page.press("Back");
    assert.equal(page.title, "Commit 0f2e9a0");
});

test("a file that a commit deleted can be brought back, but not over one that is there again", async () => {
    const run: string[][] = [];
    let isThere = false;
    const glint = await start(
        git({
            "rev-parse": (args, about) =>
                args.includes("--git-path") ? ".git/glint-index\nsha1\n" : inRepository(args, about),
            "diff-tree": ended(":100644 000000 4cb29ea3 00000000 D", "docs/größe.txt", "0\t3\tdocs/größe.txt"),
            "ls-files": () => (isThere ? "docs/größe.txt\0" : ""),
            "read-tree": (args) => void run.push(args),
            "update-index": "",
            "checkout-index": (args, { env = {} }) => void run.push([...args, env.GIT_INDEX_FILE]),
        }),
    );
    const page = await glint.run("History…", ROOT);
    await page.open(1);
    assert.deepEqual(page.menu(0), ["Show its history", "Bring the file back"]);
    await page.choose("Bring the file back", 0);
    assert.deepEqual(run, [
        // The file is as it was in the commit before.
        ["read-tree", "--index-output=.git/glint-index", "--reset", "-i", FIRST],
        ["checkout-index", "--", "docs/größe.txt", ".git/glint-index"],
        ["read-tree", "--empty"],
    ]);
    assert.deepEqual(page.notices, ["“größe.txt” is back in its folder"]);
    isThere = true;
    await assert.rejects(page.press("Bring the file back"), /There is a “größe\.txt” again, so nothing was changed/);
    assert.equal(run.length, 3);
});

test("a file isn't brought back over one with other capitals, or one that is called as its folder was", async () => {
    // Git 2.56 said this, and changed nothing. “git restore” writes over both, though no commit may have them.
    for (const [path, said] of [
        ["Readme.md", "Readme.md already exists, no checkout"],
        ["docs/a.txt", "fatal: cannot create directory at 'docs': File exists"],
    ]) {
        const glint = await start(
            git({
                "diff-tree": ended(":100644 000000 4cb29ea3 00000000 D", path, `0\t3\t${path}`),
                "ls-files": "",
                "read-tree": "",
                "update-index": "",
                "checkout-index": { errors: `${said}\n`, code: 1 },
                restore: () => assert.fail("The other file is lost"),
            }),
        );
        const page = await glint.run("History…", ROOT);
        await page.open(1);
        await assert.rejects(page.press("Bring the file back"), ({ message }) => message.includes(said));
        assert.deepEqual(page.notices, []);
    }
});

test("since a commit that deleted the file, all that is in it now is new", async () => {
    const answer: Git = (args) => {
        // Git 2.56 said this of a file that the commit hasn't.
        if (args.includes(`${RENAMED}:docs/it's new.txt`)) return { errors: "fatal: bad revision", code: 128 };
        return { text: `@@ -0,0 +1 @@\n+${args.slice(-2).join(" ")}\n`, code: 1 };
    };
    const deleted = ended(":100644 000000 f04eb265 00000000 D", "docs/it's new.txt", "0\t3\tdocs/it's new.txt");
    const glint = await start(git({ "diff-tree": deleted, diff: answer }), { files });
    const page = await glint.run("History…", file);
    await page.open(0);
    await page.press("What has changed since");
    assert.deepEqual(page.texts, ["```diff\n@@ -0,0 +1 @@\n+/dev/null docs/it's new.txt\n```"]);
});

test("a program can't be saved as it was, as Glint writes none for a plugin, and the person reads that", async () => {
    const program = `${ROOT}\\docs\\it's new.exe`;
    const glint = await start(git({ "cat-file": "MZ" }), { files: { [program]: "MZ" } });
    const page = await glint.run("History…", program);
    await page.open(1);
    await assert.rejects(page.press("Save it as it was then"), {
        name: "Error",
        message: "Glint doesn't let a plugin write files of this type, as they can be programs",
    });
});

test("of a submodule, a commit shows from where to where it went, whatever the person has set for that", async () => {
    const glint = await start(
        git({
            "diff-tree": ended(":160000 160000 93ebd737 5ef99a21 M", "parts", "1\t1\tparts"),
            diff: (args) =>
                args.includes("--submodule=short")
                    ? "@@ -1 +1 @@\n-Subproject commit 93ebd73780ef\n+Subproject commit 5ef99a21c821\n"
                    : // Git 2.56 wrote this with the setting diff.submodule=log.
                      "Submodule parts 93ebd73..5ef99a2:\n  > Go on\n",
        }),
    );
    const page = await glint.run("History…", ROOT);
    await page.open(1);
    assert.match(page.texts.at(-1) ?? "", /\+Subproject commit 5ef99a21c821/);
});

test("a repository without a commit has no history, and a folder that no commit has says so", async () => {
    const empty: Git = (args, about) => (args.includes("--verify") ? { code: 1 } : inRepository(args, about));
    const glint = await start(git({ "rev-parse": empty }));
    await assert.rejects(glint.run("History…", ROOT), /There is no commit yet/);
    const page = await (await start(git({ log: "" }))).run("History…", ROOT);
    assert.deepEqual(page.texts, ["No commit has it yet"]);
});
