// Tests what a person gets to know of a program, from what winget and Scoop say of it.

import assert from "node:assert/strict";
import { test } from "node:test";
import { aboutFrom, scoopFields, wingetFields } from "../about.ts";

const lines = (text: string) => text.split("\n");

// The beginning, the middle and the end of what `winget show --exact --id 7zip.7zip` of winget 1.30 wrote.
const SHOWN = `Found 7-Zip [7zip.7zip]
Version: 26.06
Publisher: Igor Pavlov
Publisher Url: https://7-zip.org/
Publisher Support Url: https://7-zip.org/support.html
Description: A file archiver with a high compression ratio.
Homepage: https://7-zip.org/download.html
License: LGPL-2.1
License Url: https://7-zip.org/license.txt
Release Notes:
  - Improved support for split files created by "split" utility in Linux.
  - Some bugs and vulnerabilities were fixed.
Release Notes Url: https://github.com/ip7z/7zip/releases/tag/26.06
Documentation:
  FAQ: https://7-zip.org/faq.html
Tags:
  7zfiles
  archive
Installer:
  Installer Type: wix
  Installer Url: https://github.com/ip7z/7zip/releases/download/26.06/7z2606-x64.msi
  Release Date: 2026-11-07
  Offline Distribution Supported: true`;

test("of all that winget says of a program, a person gets what helps to choose", () => {
    assert.deepEqual(aboutFrom(wingetFields(lines(SHOWN))), {
        description: "A file archiver with a high compression ratio.",
        facts: [
            ["Newest version", "26.06"],
            ["Publisher", "Igor Pavlov"],
            ["License", "LGPL-2.1"],
            ["Released", "2026-11-07"],
        ],
        links: [
            ["Help", "https://7-zip.org/support.html"],
            ["Home page", "https://7-zip.org/download.html"],
            ["License", "https://7-zip.org/license.txt"],
            ["What is new", "https://github.com/ip7z/7zip/releases/tag/26.06"],
        ],
        news: '- Improved support for split files created by "split" utility in Linux.\n- Some bugs and vulnerabilities were fixed.',
        folder: "",
        notes: "",
    });
});

test("a text keeps its paragraphs", () => {
    const shown = [
        "Description:",
        "  One.",
        "",
        "  Two.",
        "Release Notes:",
        "  - A",
        "",
        "  And more.",
        "",
        "License: MIT",
        "",
        "This line belongs to nothing.",
    ];
    const { description, news, facts } = aboutFrom(wingetFields(shown));
    assert.equal(description, "One.\n\nTwo.");
    assert.equal(news, "- A\n\nAnd more.");
    assert.deepEqual(facts, [["License", "MIT"]]);
});

test("where winget speaks another language, what has one line is shown as it comes", () => {
    const { facts, links, news } = aboutFrom(
        wingetFields([
            "已找到 7-Zip [7zip.7zip]",
            "版本： 26.06",
            "主页： https://7-zip.org/download.html",
            "发行说明：",
            "  一",
            "  二",
        ]),
    );
    assert.deepEqual(facts, [["版本", "26.06"]]);
    assert.deepEqual(links, [["主页", "https://7-zip.org/download.html"]]);
    assert.equal(news, "");
});

test("an address that isn't one is a fact, and none can end a link early", () => {
    const { facts, links } = aboutFrom(
        new Map([
            ["Homepage", "javascript:alert(1)"],
            ["License Url", "https://example.com/a>b"],
        ]),
    );
    assert.deepEqual(facts, [["Home page", "javascript:alert(1)"]]);
    assert.deepEqual(links, [["License", "https://example.com/a%3Eb"]]);
});

test("what Scoop says is read with notes of more than one line", () => {
    // Written by `scoop info 7zip`, but for the notes' second half.
    const fields = scoopFields(
        lines(`
Name        : 7zip
Description : A multi-format file archiver with high compression ratios.
Version     : 26.06
Website     : https://www.7-zip.org
License     : BSD-2-Clause, BSD-3-Clause, LGPL-2.1-or-later
Notes       : To register the context menu entry, please execute the following command:
              reg import "<root>\\install-context.reg"
`),
    );
    const { description, facts, links, notes } = aboutFrom(fields);
    assert.equal(description, "A multi-format file archiver with high compression ratios.");
    assert.deepEqual(
        facts.map(([name]) => name),
        ["Newest version", "License"],
    );
    assert.deepEqual(links, [["Home page", "https://www.7-zip.org/"]]);
    assert.equal(
        notes,
        'To register the context menu entry, please execute the following command:\nreg import "<root>\\install-context.reg"',
    );
});

test("nothing is known of a program that nobody says anything of", () => {
    const nothing = { description: "", facts: [], links: [], news: "", folder: "", notes: "" };
    assert.deepEqual(aboutFrom(wingetFields([])), nothing);
    assert.deepEqual(aboutFrom(scoopFields(["", "Could not find manifest for 'x' in local buckets."])), nothing);
});
