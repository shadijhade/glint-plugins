// Tests the page “Free up space”: what is on it, and what goes to the Recycle Bin.

import assert from "node:assert/strict";
import { test } from "node:test";
import { cells, ROOT, start } from "./start.ts";

const NOW = Date.now();
const DAY = 24 * 60 * 60 * 1000;

const sized = (size: number, days = 90) => ({ data: "x".repeat(size), modified: NOW - days * DAY });

/** An old project, and one that somebody works on. */
const files = {
    "old\\Cargo.toml": sized(1),
    "old\\target\\debug\\app.exe": sized(3_000_000),
    "new\\Cargo.toml": sized(1, 2),
    "new\\target\\debug\\app.exe": sized(5_000_000),
    "new\\tests\\__pycache__\\a.pyc": sized(1_000),
};

test("the largest comes first, and what nobody has touched for a month is ticked", async () => {
    const page = await (await start({ files })).run("Free up space…", ROOT);
    assert.deepEqual(cells(page, "Project", "Folders", "Last changed", "Size"), [
        ["new", "target", NOW - 2 * DAY, 5_000_000],
        ["old", "target", NOW - 90 * DAY, 3_000_000],
        ["new", "__pycache__", NOW - 2 * DAY, 1_000],
    ]);
    assert.deepEqual(Object.values(page.ticked), [[1]]);
    assert.deepEqual(page.buttons, ["Move 2.9 MB to the Recycle Bin"]);
});

test("a build that was made anew isn't old, however old the project is", async () => {
    const built = { "old\\Cargo.toml": sized(1), "old\\target\\app.exe": sized(7, 1) };
    const page = await (await start({ files: built })).run("Free up space…", ROOT);
    assert.deepEqual(Object.values(page.ticked), [[]]);
});

test("the button says how much is ticked, and only that goes to the Recycle Bin", async () => {
    const glint = await start({ files });
    const page = await glint.run("Free up space…", ROOT);
    await page.tick(2);
    assert.deepEqual(page.buttons, ["Move 2.9 MB to the Recycle Bin"]);
    await page.press("Move 2.9 MB to the Recycle Bin");
    assert.deepEqual(glint.plans, [
        {
            title: "Move 2.9 MB to the Recycle Bin",
            steps: [{ recycle: `${ROOT}\\old\\target` }, { recycle: `${ROOT}\\new\\tests\\__pycache__` }],
        },
    ]);
    assert.deepEqual(glint.paths.toSorted(), [
        `${ROOT}\\new\\Cargo.toml`,
        `${ROOT}\\new\\target\\debug\\app.exe`,
        `${ROOT}\\old\\Cargo.toml`,
    ]);
    assert.deepEqual(cells(page, "Project"), [["new"]]);
    assert.equal(page.texts[0], "2.9 MB is in the Recycle Bin. It is free once you empty that");
});

test("whoever says no keeps everything, and what was ticked", async () => {
    const glint = await start({ files, agrees: () => false });
    const page = await glint.run("Free up space…", ROOT);
    await page.press("Move 2.9 MB to the Recycle Bin");
    assert.equal(glint.paths.length, Object.keys(files).length);
    assert.deepEqual([page.rows.length, Object.values(page.ticked)], [3, [[1]]]);
});

test("the folders that one tool made in a project are one row, and each of them goes", async () => {
    const built = ["Api\\obj\\a.cache", "Api\\bin\\Debug\\Api.dll", "Core\\obj\\c.cache"];
    const paths = ["Shop.slnx", "Api\\Api.csproj", "Core\\Core.csproj", ...built];
    const glint = await start({ files: Object.fromEntries(paths.map((path) => [`shop\\${path}`, sized(1_000)])) });
    const page = await glint.run("Free up space…", ROOT);
    assert.deepEqual(cells(page, "Project", "Folders", "Made by", "Size"), [["shop", "bin, obj", ".NET", 3_000]]);
    await page.press("Move 2.9 KB to the Recycle Bin");
    assert.deepEqual(glint.paths.length, 3);
});

test("a repository that Git can't read is left out, as nobody knows what it keeps", async () => {
    const refusal = "fatal: detected dubious ownership in repository at 'D:/Code/new'\n";
    const glint = await start({ files, repositories: { new: { refusal } } });
    const page = await glint.run("Free up space…", ROOT);
    assert.deepEqual(cells(page, "Project"), [["old"]]);
    assert.match(page.texts[0], /^Git can't read these projects, so they are left out\. .*: D:\\Code\\new$/);
});

test("of many that Git can't read, the page names the first ones", async () => {
    const names = ["a", "b", "c", "d"];
    const all = names.flatMap((name) => [`${name}\\Cargo.toml`, `${name}\\target\\x`]);
    const glint = await start({
        files: Object.fromEntries(all.map((path) => [path, "x"])),
        repositories: Object.fromEntries(names.map((name) => [name, { refusal: "fatal: dubious ownership\n" }])),
    });
    const [note] = (await glint.run("Free up space…", ROOT)).texts;
    assert.match(note, /: D:\\Code\\a, D:\\Code\\b, D:\\Code\\c, …$/);
});

test("without Git, only what is in no repository is offered", async () => {
    const glint = await start({ files, repositories: { new: {} }, programs: {} });
    const page = await glint.run("Free up space…", ROOT);
    assert.deepEqual(cells(page, "Project"), [["old"]]);
    assert.match(page.texts[0], /^Git isn't on this PC\./);
});

test("of two folders the whole paths are shown, and one in the other counts once", async () => {
    const others = { "D:\\Clients\\old\\Cargo.toml": sized(1), "D:\\Clients\\old\\target\\a": sized(9) };
    const glint = await start({ files: { ...files, ...others } });
    const page = await glint.run("Free up space…", `${ROOT}\\old`, ROOT, "D:\\Clients");
    assert.deepEqual(cells(page, "Project"), [
        [`${ROOT}\\new`],
        [`${ROOT}\\old`],
        [`${ROOT}\\new`],
        ["D:\\Clients\\old"],
    ]);
});

test("the project itself can be chosen, or a folder in it", async () => {
    const glint = await start({ files, repositories: { new: { keeps: ["Cargo.toml", "tests/a.py"] } } });
    assert.deepEqual(cells(await glint.run("Free up space…", `${ROOT}\\old`), "Project"), [["old"]]);
    const page = await glint.run("Free up space…", `${ROOT}\\new\\tests`);
    assert.deepEqual(cells(page, "Project", "Folders"), [["tests", "__pycache__"]]);
});

test("where nothing can be made again, the page says so", async () => {
    const page = await (await start({ files: { "shop\\Cargo.toml": "" } })).run("Free up space…", ROOT);
    assert.deepEqual(page.texts, ["There is nothing here that the tools of a project could make again."]);
    assert.deepEqual(page.buttons, []);
});

test("from the list of projects, the same page has what the list has found", async () => {
    const glint = await start({ files });
    const page = await glint.place("Projects");
    assert.deepEqual(cells(page, "Project", "Can be freed"), [
        ["new", 5_001_000],
        ["old", 3_000_000],
    ]);
    await page.press("Free up space…");
    await page.press("Move 2.9 MB to the Recycle Bin");
    await page.press("Back");
    assert.deepEqual(cells(page, "Project", "Can be freed"), [
        ["new", 5_001_000],
        ["old", null],
    ]);
    const { [ROOT]: kept } = Object(glint.stored.get("projects"));
    assert.deepEqual(kept.map(({ space }: { space: number }) => space).toSorted(), [0, 5_001_000]);
});

test("the menu of a project has the same page for it alone, where all of it is ticked", async () => {
    const empty = { "empty\\Cargo.toml": sized(1, 1) };
    const page = await (await start({ files: { ...files, ...empty } })).place("Projects");
    assert.deepEqual(cells(page, "Project"), [["empty"], ["new"], ["old"]]);
    assert.deepEqual(page.menu(0), []);
    await page.choose("Free up space…", 1);
    assert.deepEqual(cells(page, "Project", "Folders"), [
        ["new", "target"],
        ["new", "__pycache__"],
    ]);
    assert.deepEqual(new Set(page.list("gone 0").items), new Set([`${ROOT}\\new`]));
    assert.deepEqual(page.ticked, { "gone 0": [0, 1] });
    await page.press("Back");
    await page.press("Free up space…");
    assert.equal(page.rows.length, 3);
    assert.deepEqual(page.ticked, { "gone 0": [1] });
});
