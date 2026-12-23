// Tests the page of one program, and the one that says what goes before a program is removed.

import assert from "node:assert/strict";
import { test } from "node:test";
import { changes, startPc, untilDone, type Package } from "./pc.ts";

const winget = (): Package[] => [
    { id: "Mozilla.Firefox", name: "Firefox", newest: "162.0.2" },
    { id: "ARP\\Machine\\X64\\Old Tool", name: "Old Tool", version: "1.0", source: "" },
];

const SHOWN = `Found Firefox [Mozilla.Firefox]
Version: 162.0.2
Publisher: Somebody
Description:
  A browser for *everybody*.

  It has two paragraphs.
Homepage: https://example.com/firefox
License: MPL-2.0
License Url: https://example.com/license
Release Notes:
  - **One**
  - Two

  And more.
`;

test("the page of a program has what its publisher says, and installs it from there", async () => {
    const { glint, asked } = await startPc({ winget: winget(), instead: { "winget show": SHOWN } });
    const page = await glint.place("Programs");
    await page.fill("Show", "Get more");
    await page.fill("Look for", "firefox");
    await page.press("Search");
    await page.open(0);
    assert.equal(page.title, "Firefox");
    assert.deepEqual(page.facts, {
        From: "winget",
        "Newest version": "162.0.2",
        Publisher: "Somebody",
        License: "MPL-2.0",
    });
    // What is new comes in Markdown, and the rest doesn't.
    assert.deepEqual(page.texts, [
        "A browser for \\*everybody\\*\\.",
        "It has two paragraphs\\.",
        "[Home page](<https://example.com/firefox>) · [License](<https://example.com/license>)",
        "## What is new",
        "- **One**  \n- Two  \n  \nAnd more.",
    ]);
    assert.deepEqual(page.buttons, ["Back", "Install"]);
    await page.press("Install");
    await untilDone(page);
    assert.deepEqual(changes(asked), [
        "winget install --exact --id Mozilla.Firefox --source winget --disable-interactivity",
    ]);
});

test("of a program that is from elsewhere only what Windows knows is on its page", async () => {
    const details = "Old Tool [ARP\\Machine\\X64\\Old Tool]\r\nVersion: 1.0\r\nPublisher: Somebody\r\n";
    const { glint, asked } = await startPc({ winget: winget(), instead: { "winget list --exact": details } });
    const page = await glint.place("Programs");
    await page.fill("Show", "Installed");
    await assert.rejects(page.press("Show more"), /can't be pressed now/);
    await page.tick(0);
    await page.press("Show more");
    // Nobody says that this version is the newest one.
    assert.deepEqual(page.facts, { From: "Elsewhere", "On this PC": "1.0", Publisher: "Somebody" });
    assert.deepEqual(page.texts, []);
    assert.deepEqual(page.buttons, ["Back", "Remove…"]);
    assert.ok(!asked.some((command) => command.startsWith("winget show")));
});

test("Scoop is asked for the program of the bucket that it is from, and its notes are shown as they are", async () => {
    const info = "\r\nName  : tool\r\nNotes : Run *this* first:\r\n        tool --setup\r\n";
    const { glint, asked } = await startPc({
        winget: [],
        scoop: [{ id: "tool", version: "1.0", source: "extras" }],
        instead: { "scoop info": info },
    });
    const page = await glint.place("Programs");
    await page.fill("Show", "Installed");
    await page.open(0);
    assert.deepEqual(page.texts, ["```\nRun *this* first:\ntool --setup\n```"]);
    assert.ok(asked.includes("scoop info extras/tool"));
});

test("before a removal the page says who does it, and what becomes of what the program has saved", async () => {
    const { glint } = await startPc({
        winget: [
            { id: "9NP49GZ57VX6", name: "A", version: "1.0", source: "msstore" },
            { id: "MSIX\\B_1.0_x64__8wekyb3d8bbwe", name: "B", version: "1.0", source: "" },
            { id: "C.C", name: "C", version: "1.0" },
        ],
        scoop: [{ id: "d", version: "1.0" }],
    });
    const page = await glint.place("Programs");
    await page.fill("Show", "Installed");
    const said = [];
    for (const row of [0, 1, 2, 3]) {
        await page.tick(row);
        await page.press("Remove…");
        said.push([page.facts.From, ...page.texts]);
        await page.press("Back");
    }
    assert.deepEqual(said, [
        ["Microsoft Store", "Windows removes it with all that it has saved for itself."],
        ["Elsewhere", "Windows removes it with all that it has saved for itself."],
        ["winget", "Its own uninstaller does this, and can ask you something. What it saved often stays."],
        ["Scoop", "Scoop deletes the program's folder. Its settings stay, for the next time you install it."],
    ]);
});
