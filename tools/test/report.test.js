// What is said of a plugin.

import assert from "node:assert/strict";
import { test } from "node:test";
import { inMarkdown, inTerminal, meaningOf, plain } from "../lib/report.js";
import { manifestOf } from "./scratch.js";

const FOUND = {
    id: "word-count",
    manifest: manifestOf("word-count", { name: "Word Count" }),
    files: new Map([
        ["main.ts", new Uint8Array(3000)],
        ["CHANGELOG.md", new Uint8Array(9000)],
    ]),
    steps: [
        { name: "files", faults: [] },
        { name: "code", faults: [{ text: "There is no `x`", file: "main.ts", line: 3 }] },
        { name: "tests", faults: [{ text: "it counts: 1 isn't 2" }], passed: 4, printed: "a line\n```\n" },
    ],
    isFine: false,
};

test("what is found is there to read in a terminal", () => {
    assert.equal(
        inTerminal(FOUND),
        [
            "✗ Word Count 1.0.0",
            "  ✓ Files",
            "  ✗ Code",
            "      main.ts, line 3: There is no `x`",
            "  ✗ Tests (4 passed)",
            "      it counts: 1 isn't 2",
            "",
            "a line\n```\n",
            "",
        ].join("\n"),
    );
});

test("who reads the code sees what it may do, and what is new of that", () => {
    const page = inMarkdown(FOUND, new Set(["write:beside"]));
    assert.match(page, /^## Word Count 1\.0\.0\n\nCounts the lines and words of text files, and .* · Ada · MIT\n/);
    assert.match(page, /\n- Read the files and folders that it is used on\n  <br>_To count the words in the files_\n/);
    assert.match(page, /\n- \*\*New:\*\* Write new files beside those that it is used on\n/);
    assert.match(page, /\n1 files with 3 KB come along\.\n/);
    assert.match(page, /\n- ✅ Files\n- ❌ Code\n  - main\.ts, line 3: There is no \\`x\\`\n- ❌ Tests \(4 passed\)\n/);
    // What the tests print can't end the box that it stands in.
    assert.match(page, /\n````\na line\n```\n\n````\n/);
    assert.match(page, /Some of it has to be put right\.\n$/);
    const { may, ...rest } = FOUND.manifest;
    assert.match(inMarkdown({ ...FOUND, manifest: rest }), /Nothing but calculate from what it is given\./);
});

test("a plugin's words are text and nothing else", () => {
    assert.equal(plain("[a](b) <b> @ada #1"), "\\[a\\]\\(b\\) \\<b\\> @\u2060ada \\#\u20601");
    assert.equal(plain("https://example.com www.example.com"), "https://\u2060example.com www.\u2060example.com");
    assert.equal(plain("two\nlines"), "two lines");
    assert.equal(meaningOf("run:git"), "**Start `git`, which can do all that the person can**");
    assert.equal(meaningOf("reach:a`b"), "Reach `` a`b `` on the internet");
    assert.equal(meaningOf("else"), "`else`");
});
