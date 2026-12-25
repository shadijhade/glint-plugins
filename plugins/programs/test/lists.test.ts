// Tests the lists “Installed” and “Get more”: how programs are found, installed and removed.

import assert from "node:assert/strict";
import { test } from "node:test";
import { PICKS } from "../picks.ts";
import { changes, startPc, until, untilDone, type Package } from "./pc.ts";

const winget = (): Package[] => [
    { id: "7zip.7zip", name: "7-Zip", version: "26.06", newest: "26.06" },
    { id: "Mozilla.Firefox", name: "Firefox", newest: "162.0.2" },
    { id: "VideoLAN.VLC", name: "VLC media player", version: "3.0.24", newest: "3.0.24" },
    { id: "ARP\\Machine\\X64\\Old Tool", name: "Old Tool", version: "1.0", source: "" },
];
const scoop = (): Package[] => [
    { id: "ripgrep", version: "15.1.0", newest: "15.1.0", info: "Global install" },
    { id: "firefox", newest: "162.0.1" },
];

test("all programs are listed with where they are from, and a part of a name finds one", async () => {
    const { glint } = await startPc({ winget: winget(), scoop: scoop() });
    const page = await glint.place("Programs");
    assert.ok(page.texts.includes("Everything is up to date"));
    await page.fill("Show", "Installed");
    assert.deepEqual(page.rows, [
        ["7-Zip", "26.06", "winget"],
        ["Old Tool", "1.0", "Elsewhere"],
        ["ripgrep", "15.1.0", "Scoop"],
        ["VLC media player", "3.0.24", "winget"],
    ]);
    await page.fill("Find", "vlc PLAYER");
    assert.deepEqual(page.rows, [["VLC media player", "3.0.24", "winget"]]);
    assert.ok(page.texts.includes("1 of 4 programs"));
});

test("the menu of a program has what can be done with it", async () => {
    const { glint, asked } = await startPc({ winget: winget() });
    const page = await glint.place("Programs");
    await page.fill("Show", "Installed");
    assert.deepEqual(page.menu(0), ["Show more", "Remove…"]);
    await page.choose("Remove…", 0);
    assert.equal(page.title, "Remove “7-Zip”");
    await page.press("Back");

    await page.fill("Show", "Get more");
    const row = (name: string) => page.rows.findIndex(([other]) => other === name);
    // One of these is on the PC.
    assert.deepEqual(page.menu(row("VLC")), ["Show more", "Remove…"]);
    assert.deepEqual(page.menu(row("Firefox")), ["Show more", "Install"]);
    await page.tick(row("Notepad++"));
    await page.choose("Install", row("Firefox"));
    await untilDone(page);
    assert.deepEqual(changes(asked), [
        "winget install --exact --id Mozilla.Firefox --source winget --disable-interactivity",
    ]);
});

test("a removal says what goes before anything does", async () => {
    const details = "7-Zip [7zip.7zip]\r\nVersion: 26.06\r\nInstalled Location: C:\\Program Files\\7-Zip\\\r\n";
    const { glint, asked } = await startPc({
        winget: winget(),
        instead: { "winget list --exact --id 7zip.7zip": details },
    });
    const page = await glint.place("Programs");
    await page.fill("Show", "Installed");
    await page.tick(0);
    await page.press("Remove…");
    assert.equal(page.title, "Remove “7-Zip”");
    assert.deepEqual(page.facts, { From: "winget", "On this PC": "26.06", Folder: "C:\\Program Files\\7-Zip\\" });
    assert.deepEqual(changes(asked), []);

    await page.press("Remove");
    await untilDone(page);
    assert.deepEqual(changes(asked), [
        "winget uninstall --exact --id 7zip.7zip --source winget --disable-interactivity",
    ]);
    assert.deepEqual(
        page.rows.map(([name]) => name),
        ["Old Tool", "VLC media player"],
    );
});

test("a program can be removed though winget can't say more of it, as without the internet", async () => {
    const instead = { "winget show": { text: "The server name could not be resolved\r\n", code: 0x80072ee7 } };
    const { glint, asked } = await startPc({ winget: winget(), instead });
    const page = await glint.place("Programs");
    await page.fill("Show", "Installed");
    await page.tick(0);
    await page.press("Remove…");
    assert.equal(page.title, "Remove “7-Zip”");
    assert.deepEqual(page.facts, { From: "winget", "On this PC": "26.06" });
    await page.press("Remove");
    await until(() => page.buttons.includes("Back"));
    assert.equal(changes(asked).length, 1);
});

test("a program that is from no source is removed by the name that Windows has for it", async () => {
    const { glint, asked } = await startPc({ winget: winget() });
    const page = await glint.place("Programs");
    await page.fill("Show", "Installed");
    await page.tick(1);
    await page.press("Remove…");
    await page.press("Remove");
    await until(() => page.buttons.includes("Back"));
    assert.deepEqual(changes(asked), [
        "winget uninstall --exact --id ARP\\Machine\\X64\\Old Tool --disable-interactivity",
    ]);
});

test("of a program that is here in two versions, the one that was chosen is removed", async () => {
    const runtime = (version: string, newest: string) => {
        return { id: "Microsoft.DotNet.Runtime", name: `.NET Runtime ${version}`, version, newest };
    };
    const { glint, asked } = await startPc({ winget: [runtime("8.0.22", "8.0.23"), runtime("10.0.1", "10.0.1")] });
    const page = await glint.place("Programs");
    await page.fill("Show", "Installed");
    assert.deepEqual(page.rows, [
        [".NET Runtime 8.0.22", "8.0.22", "winget"],
        [".NET Runtime 10.0.1", "10.0.1", "winget"],
    ]);
    await page.open(1);
    assert.equal(page.facts["On this PC"], "10.0.1");
    await page.press("Back");
    await page.tick(0);
    await page.press("Remove…");
    await page.press("Remove");
    await until(() => page.buttons.includes("Back"));
    assert.match(changes(asked)[0], /--id Microsoft\.DotNet\.Runtime --source winget --version 8\.0\.22 /);

    await page.press("Back");
    await until(() => page.rows.length === 1);
});

test("Scoop keeps a program's settings unless the person wants them to go", async () => {
    const { glint, asked } = await startPc({ winget: [], scoop: scoop() });
    const page = await glint.place("Programs");
    await page.fill("Show", "Installed");
    await page.open(0);
    assert.deepEqual(page.facts, { From: "Scoop", "On this PC": "15.1.0", "Newest version": "15.1.0", License: "MIT" });
    await page.press("Remove…");
    await page.fill("Remove its settings, too", true);
    await page.press("Remove");
    await until(() => page.buttons.includes("Back"));
    assert.deepEqual(changes(asked), ["scoop uninstall ripgrep --global --purge"]);
});

test("a few programs worth having are there before any search, and those on the PC are marked", async () => {
    const { glint, asked } = await startPc({ winget: winget() });
    const page = await glint.place("Programs");
    await page.fill("Show", "Get more");
    const marked = page.rows.filter(([, , mark]) => mark).map(([name]) => name);
    assert.deepEqual(marked, ["VLC", "7-Zip"]);
    assert.equal(page.rows.length, PICKS.flatMap(({ programs }) => Object.keys(programs)).length);
    // One that is there already isn't installed again.
    await page.tick(...page.rows.flatMap(([name], at) => (["Firefox", "VLC"].includes(name) ? [at] : [])));
    await page.press("Install 1 program");
    await untilDone(page);
    assert.deepEqual(changes(asked), [
        "winget install --exact --id Mozilla.Firefox --source winget --disable-interactivity",
    ]);
});

test("a search finds programs in winget, and later those of Scoop", async () => {
    const { promise, resolve } = Promise.withResolvers<string>();
    const { glint, asked } = await startPc({
        winget: winget(),
        scoop: scoop(),
        instead: { "scoop search": () => promise },
    });
    const page = await glint.place("Programs");
    await page.fill("Show", "Get more");
    await page.fill("Look for", " firefox ");
    await page.press("Search");
    assert.deepEqual(page.rows, [["Firefox", "162.0.2", "winget", null]]);
    assert.ok(page.blocks.some((block) => block.progress?.text === "Scoop is still looking"));
    assert.deepEqual(page.texts, []);
    resolve("Name    Version Source\n----    ------- ------\nfirefox 162.0.1 extras\n");
    await until(() => page.rows.length === 2);
    assert.deepEqual(page.rows[1], ["firefox", "162.0.1", "Scoop", null]);

    await page.tick(1);
    await page.press("Install 1 program");
    await until(() => page.buttons.includes("Back"));
    assert.deepEqual(changes(asked), ["scoop install extras/firefox"]);
});

test("nothing is said to be missing before Scoop has looked, too", async () => {
    const { promise, resolve } = Promise.withResolvers<string>();
    const { glint } = await startPc({ winget: winget(), scoop: scoop(), instead: { "scoop search": () => promise } });
    const page = await glint.place("Programs");
    await page.fill("Show", "Get more");
    await page.fill("Look for", "nothing");
    await page.press("Search");
    assert.deepEqual(page.texts, []);
    // Scoop names what is in buckets that aren't here, too. That can't be installed.
    resolve("Results from other known buckets...\n\nName    Source\n----    ------\nnothing extras\n");
    await until(() => page.texts.length > 0);
    assert.deepEqual(page.texts, ["Nothing was found for “nothing”"]);
    assert.deepEqual(page.rows, []);
    await page.press("Clear");
    assert.ok(page.rows.length > 0);
});

test("a search doesn't wait for a Scoop that can't look, and says why it can't", async () => {
    const instead = { "scoop search": () => Promise.reject(new Error("scoop isn't on this PC")) };
    const { glint } = await startPc({ winget: winget(), scoop: scoop(), instead });
    const page = await glint.place("Programs");
    await page.fill("Show", "Get more");
    for (const [words, found] of [
        ["firefox", ["Firefox"]],
        ["nothing", []],
    ] as const) {
        await page.fill("Look for", words);
        await page.press("Search");
        await until(() => !page.blocks.some(({ progress }) => progress));
        assert.deepEqual(page.texts, ["scoop isn't on this PC"]);
        assert.deepEqual(
            page.rows.map(([name]) => name),
            found,
        );
    }
    assert.deepEqual(glint.log, []);
});

test("what Scoop finds is there though winget can't look", async () => {
    const instead = { "winget search": { code: 0x8a15004b } };
    const { glint } = await startPc({ winget: winget(), scoop: scoop(), instead });
    const page = await glint.place("Programs");
    await page.fill("Show", "Get more");
    await page.fill("Look for", "firefox");
    await page.press("Search");
    await until(() => page.rows.length > 0);
    assert.deepEqual(page.rows, [["firefox", "162.0.1", "Scoop", null]]);
    assert.deepEqual(page.texts, ["winget can't reach its sources. Look at your connection, then try again"]);
});

test("a search that finds more than there is room for says so", async () => {
    const tools = Array.from({ length: 200 }, (_, at) => ({ id: `Some.Tool${at}`, name: `Tool ${at}`, newest: "1.0" }));
    const { glint } = await startPc({ winget: tools });
    const page = await glint.place("Programs");
    await page.fill("Show", "Get more");
    await page.fill("Look for", "tool");
    await page.press("Search");
    assert.deepEqual(page.texts, ["There are more than these. Another word finds fewer."]);
    assert.equal(page.rows.length, 200);
});

test("where winget has only one source, neither a version nor a tag is taken for it", async () => {
    const { glint, asked } = await startPc({
        winget: [
            { id: "Mozilla.Firefox", name: "Firefox", newest: "162.0.2", source: "", tag: "browser" },
            { id: "Zen.Browser", name: "Zen Browser", newest: "1.9", source: "" },
            { id: "Some.Tool", name: "Some Tool", newest: "v2", source: "" },
        ],
    });
    const page = await glint.place("Programs");
    await page.fill("Show", "Get more");
    for (const [words, name, version] of [
        ["firefox", "Firefox", "162.0.2"],
        ["browser", "Firefox", "162.0.2"],
        ["tool", "Some Tool", "v2"],
        ["zen", "Zen Browser", "1.9"],
    ]) {
        await page.fill("Look for", words);
        await page.press("Search");
        assert.deepEqual(page.rows[0], [name, version, "winget", null]);
    }
    await page.tick(0);
    await page.press("Install 1 program");
    await untilDone(page);
    assert.deepEqual(changes(asked), ["winget install --exact --id Zen.Browser --disable-interactivity"]);
});

test("what a person types isn't taken for a pattern or an option", async () => {
    const { glint, asked } = await startPc({ winget: winget(), scoop: scoop() });
    const page = await glint.place("Programs");
    await page.fill("Show", "Get more");
    await page.fill("Look for", '--help & notepad++ (x64) "');
    await page.press("Search");
    await until(() => page.texts.some((text) => text.startsWith("Nothing was found")));
    const searches = asked.filter((command) => command.includes(" search "));
    assert.deepEqual(searches, [
        'winget search --query=--help & notepad++ (x64) " --count 200 --disable-interactivity',
        "scoop search help.*notepad\\+\\+.*x64",
    ]);

    asked.length = 0;
    for (const words of ["-h", "--"]) {
        await page.fill("Look for", words);
        await page.press("Search");
        await until(() => page.texts.includes(`Nothing was found for “${words}”`));
    }
    // Of dashes alone nothing is left for Scoop.
    assert.deepEqual(asked, [
        "winget search --query=-h --count 200 --disable-interactivity",
        "scoop search h",
        "winget search --query=-- --count 200 --disable-interactivity",
    ]);
});
