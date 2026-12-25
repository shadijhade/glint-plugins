// Tests “Who wrote this…”. Git 2.56 said this of a repository with three commits, of which the second gave the file another
// name.

import assert from "node:assert/strict";
import { test } from "node:test";
import { answering, ended, inRepository, ROOT, start, type Git } from "./start.ts";

const BLAME = "Who wrote this…";
const FILE = `${ROOT}\\docs\\it's new.txt`;
const FIRST = "0f2e9a0f4dbad9d9d94d35887209562f909c4f10";
const RENAMED = "59800ece60da16b840cc761b30fdc4ff200490a0";

const said = `${FIRST} 1 1 1
author Ada Müller
author-mail <ada@example.com>
author-time 1790000000
author-tz +0000
committer Ada Müller
committer-mail <ada@example.com>
committer-time 1790000000
committer-tz +0000
summary Begin
boundary
filename docs/größe.txt
\tone
${RENAMED} 2 2 1
author Bea
author-mail <bea@example.com>
author-time 1790086400
author-tz +0000
committer Bea
committer-mail <bea@example.com>
committer-time 1790086400
committer-tz +0000
summary Rename it
previous ${FIRST} docs/größe.txt
filename docs/it's new.txt
\t2
${FIRST} 3 3 1
\tthree
${"0".repeat(40)} 4 4 1
author Not Committed Yet
author-mail <not.committed.yet>
author-time 1790200000
author-tz +0000
committer Not Committed Yet
committer-mail <not.committed.yet>
committer-time 1790200000
committer-tz +0000
summary Version of docs/it's new.txt from docs/it's new.txt
previous 59800ece60da16b840cc761b30fdc4ff200490a0 docs/it's new.txt
filename docs/it's new.txt
\tfour
`;

const answers = { "rev-parse": inRepository, "ls-files": "docs/it's new.txt\0", blame: said };
const files = { [FILE]: "one\n2\nthree\nfour\n" };

test("the lines of a file stand under the commits that they come from", async () => {
    const glint = await start(answering(answers), { files });
    const page = await glint.run(BLAME, FILE);
    assert.equal(page.title, "Who wrote “it's new.txt”");
    assert.deepEqual(page.rows, [
        [1, "one"],
        [2, "2"],
        [3, "three"],
        [4, "four"],
    ]);
    const [{ table }] = page.blocks;
    assert.equal(table.columns[1].kind, "code");
    assert.deepEqual(
        table.groups.map(([row, head]: [number, string]) => [row, head.replace(/ on .+/, "")]),
        [
            [0, "Begin, by Ada Müller"],
            [1, "Rename it, by Bea"],
            [2, "Begin, by Ada Müller"],
            [3, "Not in a commit yet"],
        ],
    );
});

test("a line that is opened shows its commit, with the file under the name that it had there", async () => {
    const glint = await start(
        answering({
            ...answers,
            log: ended(
                FIRST,
                "",
                "",
                "ada@example.com",
                "Ada Müller",
                "1790000000",
                "Ada Müller",
                "1790000000",
                "Begin\n",
            ),
            "diff-tree": ended(":000000 100644 0 1 A", "a.txt", ":000000 100644 0 2 A", "docs/größe.txt"),
            show: "@@ -0,0 +1 @@\n+one\n",
        }),
        { files },
    );
    const page = await glint.run(BLAME, FILE);
    await page.open(2);
    assert.deepEqual([page.title, page.ticked], ["Commit 0f2e9a0", { table: [1] }]);
    await page.press("Back");
    await page.open(3);
    assert.deepEqual([page.rows.length, page.notices], [4, ["This line isn't in a commit yet"]]);
});

test("from a line that a commit changed, one goes back to the file as it was before that", async () => {
    const asked: string[][] = [];
    const first = said.slice(0, said.indexOf(RENAMED)) + `${FIRST} 2 2\n\ttwo\n`;
    const blame: Git = (args) => {
        asked.push(args);
        return args.includes(FIRST) ? first : said;
    };
    let size = "8\n";
    const glint = await start(answering({ ...answers, blame, "cat-file": () => size }), { files });
    const page = await glint.run(BLAME, FILE);
    const [show, copy] = ["Show the commit", "Copy the commit's ID"];
    assert.deepEqual(
        page.rows.map((_, row) => page.menu(row)),
        // There was no file before the first commit, and the last line is in none.
        [[show, copy], [show, "Show the file before this commit", copy], [show, copy], []],
    );
    await page.choose(copy, 1);
    assert.deepEqual(glint.copied, [RENAMED]);
    await page.choose("Show the file before this commit", 1);
    assert.equal(page.title, "Who wrote “it's new.txt” before 59800ec");
    assert.deepEqual(asked.at(-1)?.slice(4), [FIRST, "--", "docs/größe.txt"]);
    assert.deepEqual(page.rows, [
        [1, "one"],
        [2, "two"],
    ]);
    await page.press("Back");
    assert.equal(page.rows.length, 4);
    size = "0\n";
    await assert.rejects(page.choose("Show the file before this commit", 1), /It was empty before that/);
});

/** Git with a file of so many lines, of which the first is very long. */
function gitWith(lines: number): Git {
    const blame: Git = ([, , , range]) => {
        const [from, count] = range.split(",+").map(Number);
        if (from > lines) return { errors: `fatal: file docs/it's new.txt has only ${lines} lines\n`, code: 128 };
        const numbers = Array.from({ length: Math.min(count, lines - from + 1) }, (_, at) => from + at);
        return numbers.map((n) => `${FIRST} ${n} ${n}\nauthor Ada\n\t${n === 1 ? "x".repeat(90_000) : n}\n`).join("");
    };
    return answering({ ...answers, blame });
}

test("a long file is shown in parts, and of a very long line only the beginning", async () => {
    const page = await (await start(gitWith(12_000), { files })).run(BLAME, FILE);
    assert.deepEqual([page.rows.length, page.rows[0][1].length < 1_000], [5_000, true]);
    await page.press("Show the lines after");
    await page.press("Show the lines after");
    assert.deepEqual(
        [page.rows[0], page.rows.at(-1)],
        [
            [10_001, "10001"],
            [12_000, "12000"],
        ],
    );
    assert.deepEqual(page.buttons, ["Show the lines before"]);
    await page.press("Show the lines before");
    assert.deepEqual(page.rows[0], [5_001, "5001"]);
});

test("a file that ends where a part of it does has no lines after that", async () => {
    const page = await (await start(gitWith(5_000), { files })).run(BLAME, FILE);
    assert.deepEqual([page.rows.length, page.buttons], [5_000, []]);
});

test("a file that is no text, or that is empty or in no commit, has no lines to tell of", async () => {
    const picture = await start(answering(answers), { files: { [FILE]: Uint8Array.of(0x89, 0x50, 0, 0x1a) } });
    await assert.rejects(picture.run(BLAME, FILE), /It isn't a text that Git can read line by line/);
    const empty = await start(gitWith(0), { files: { [FILE]: "" } });
    await assert.rejects(empty.run(BLAME, FILE), /It is empty/);
    const unknown = await start(answering({ ...answers, "ls-files": "" }), { files });
    await assert.rejects(unknown.run(BLAME, FILE), /No commit has it yet/);
});
