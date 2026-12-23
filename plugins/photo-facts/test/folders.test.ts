import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint, type FileAbout, type FileData } from "glint/test";
import plugin from "../main.ts";
import type { Bytes } from "../photo/bytes.ts";
import manifest from "../plugin.json" with { type: "json" };
import { exifSegment, jfif, jpegOf } from "./formats.ts";
import { exifOf, TAG, text } from "./making.ts";

type Files = Record<string, FileData | FileAbout>;

const start = (files: Files, agrees: () => boolean | number[] = () => true) =>
    startGlint({ plugin, manifest, files, agrees });

const takenAt = (time: string): Bytes => jpegOf([exifSegment(exifOf({ [TAG.shot]: { [TAG.taken]: text(time) } }))]);

const PHOTO = takenAt("2026:05:03 07:14:09");

/** Where these photos are to go, after some fields of the page are filled in. */
async function movesFor(files: Files, fields: Record<string, string | boolean> = {}) {
    const glint = await start(files, () => false);
    const page = await glint.run("Sort into folders…", ...Object.keys(files));
    for (const [field, value] of Object.entries(fields)) await page.fill(field, value);
    await page.press(page.buttons[0]);
    return Object.fromEntries(glint.plans[0].steps.map(({ move, to }) => [move, to]));
}

test("photos go into folders for the year and the month", async () => {
    const files = {
        "C:\\Photos\\b.jpg": PHOTO,
        "C:\\Photos\\a.jpg": takenAt("2025:12:24 18:00:00"),
        // What a program keeps beside a photo goes with it.
        "C:\\Photos\\a.jpg.xmp": "<xmp/>",
    };
    const glint = await start(files);
    const page = await glint.run("Sort into folders…", ...Object.keys(files));
    assert.deepEqual(page.rows, [
        ["a.jpg", "2025-12-24 18:00:00"],
        ["a.jpg.xmp", "2025-12-24 18:00:00"],
        ["b.jpg", "2026-05-03 07:14:09"],
    ]);
    const { groups } = page.blocks.find((block) => block.table).table;
    assert.deepEqual(groups, [
        [0, "2025\\12"],
        [2, "2026\\05"],
    ]);
    await page.press("Move 3 files");
    assert.deepEqual(glint.paths.toSorted(), [
        "C:\\Photos\\2025\\12\\a.jpg",
        "C:\\Photos\\2025\\12\\a.jpg.xmp",
        "C:\\Photos\\2026\\05\\b.jpg",
    ]);
    const { title } = glint.plans[0];
    assert.deepEqual([title, page.notices, page.isOpen], ["Sort 3 files into folders", ["3 files are moved"], false]);
});

test("the folders are what the person chooses, and each choice is one of them", async () => {
    const files = { "C:\\a.jpg": PHOTO };
    for (const folder of ["2026\\05", "2026\\2026-05", "2026\\2026-05-03", "2026-05", "2026-05-03"]) {
        assert.deepEqual(await movesFor(files, { pattern: folder }), { "C:\\a.jpg": `C:\\${folder}` });
    }
});

test("photos that are in the right folder already stay there", async () => {
    const files = { "C:\\2026\\05\\a.jpg": PHOTO, "C:\\2026\\05\\b.jpg": takenAt("2026:05:31 23:59:59") };
    const page = await (await start(files)).run("Sort into folders…", ...Object.keys(files));
    assert.deepEqual([page.rows, page.texts], [[], ["All of them are in these folders already"]]);
    await assert.rejects(page.press("Move 0 files"), /can't be pressed/);
    // One in the folder of its year only goes into the one of its month there.
    assert.deepEqual(await movesFor({ "C:\\2026\\a.jpg": PHOTO }), { "C:\\2026\\a.jpg": "C:\\2026\\05" });
});

test("photos that don't say their time stay where they are, or go by their name or the date of the file", async () => {
    const files = {
        "C:\\a.jpg": PHOTO,
        "C:\\IMG_20260604_080000.jpg": jpegOf([jfif()]),
        "C:\\scan.jpg": { data: jpegOf([jfif()]), modified: new Date(2026, 6, 5) },
    };
    assert.deepEqual(await movesFor(files), { "C:\\a.jpg": "C:\\2026\\05" });
    assert.deepEqual(await movesFor(files, { lenient: true }), {
        "C:\\a.jpg": "C:\\2026\\05",
        "C:\\IMG_20260604_080000.jpg": "C:\\2026\\06",
        "C:\\scan.jpg": "C:\\2026\\07",
    });
    const page = await (await start(files)).run("Sort into folders…", ...Object.keys(files));
    assert.deepEqual(page.texts, ["2 photos don't say when they were taken"]);
    const alone = await (await start(files)).run("Sort into folders…", "C:\\scan.jpg");
    assert.deepEqual(alone.texts, ["1 photo doesn't say when it was taken"]);
    await page.fill("lenient", true);
    assert.deepEqual(
        page.rows.map((row) => row[2]),
        ["Photo", "Name of the file", "Date of the file"],
    );
});

test("new photos join those that were sorted before, and take the place of none", async () => {
    const files = { "C:\\Photos\\a.jpg": PHOTO, "C:\\Photos\\2026\\05\\a.jpg": "another one" };
    const glint = await start(files);
    const page = await glint.run("Sort into folders…", "C:\\Photos");
    assert.deepEqual(page.rows, [["a.jpg", "2026-05-03 07:14:09"]]);
    await page.press("Move 1 file");
    assert.deepEqual(glint.paths, ["C:\\Photos\\2026\\05\\a.jpg", "C:\\Photos\\2026\\05\\a (2).jpg"]);
    assert.equal(glint.text("C:\\Photos\\2026\\05\\a.jpg"), "another one");
});

test("photos from several folders are told apart by the folders that they are in", async () => {
    const files = { "C:\\Trip\\a.jpg": PHOTO, "C:\\Trip\\Sent\\a.jpg": PHOTO };
    const page = await (await start(files)).run("Sort into folders…", "C:\\Trip\\a.jpg", "C:\\Trip\\Sent");
    assert.deepEqual(
        page.rows.map(([name]) => name),
        ["a.jpg", "Sent\\a.jpg"],
    );
});

test("nothing is moved when the person doesn't agree, or when there is no photo", async () => {
    const glint = await start({ "C:\\a.jpg": PHOTO, "C:\\b.txt": "text" }, () => false);
    const page = await glint.run("Sort into folders…", "C:\\a.jpg");
    await page.press("Move 1 file");
    assert.deepEqual([glint.paths, page.isOpen, page.notices], [["C:\\a.jpg", "C:\\b.txt"], true, []]);
    await assert.rejects(glint.run("Sort into folders…", "C:\\b.txt"), {
        message: "“b.txt” isn't a photo that can be read here",
    });
});

test("the person agrees to ten thousand files at a time, as a plan can't have more", async () => {
    const files: Files = {};
    // Only the photos are read. What programs keep beside them goes along.
    for (let photo = 0; photo < 101; photo++) {
        files[`C:\\Photos\\${photo}.jpg`] = PHOTO;
        for (let other = 1; other < 100; other++) files[`C:\\Photos\\${photo}.${other}`] = "";
    }
    for (const [command, button] of [
        ["Sort into folders…", "Move 10,100 files"],
        ["Name by date…", "Rename 10,100 files"],
    ]) {
        const glint = await start(files, () => [0]);
        const page = await glint.run(command, "C:\\Photos");
        await page.press(button);
        assert.deepEqual([glint.plans.map(({ steps }) => steps.length), page.isOpen], [[10_000, 100], false]);
        assert.match(page.notices[0], /^2 files are /);
    }
});
