import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint, type FileAbout, type FileData } from "glint/test";
import plugin from "../main.ts";
import type { Bytes } from "../photo/bytes.ts";
import manifest from "../plugin.json" with { type: "json" };
import { exifSegment, jfif, jpegOf, xmpSegment } from "./formats.ts";
import { exifOf, TAG, text, xmpOf } from "./making.ts";

type Files = Record<string, FileData | FileAbout>;

const start = (files: Files, agrees = () => true) => startGlint({ plugin, manifest, files, agrees });

const takenAt = (time: string): Bytes => jpegOf([exifSegment(exifOf({ [TAG.shot]: { [TAG.taken]: text(time) } }))]);

const PHOTO = takenAt("2026:05:03 07:14:09");

/** A photo that doesn't say when it was taken, in a file from this time. */
const fileFrom = (...time: [number, number, number, number, number, number]): FileAbout => ({
    data: jpegOf([jfif()]),
    modified: new Date(...time),
});

/** What the page shows for these files in a folder, after some of its fields are filled in. */
async function namesFor(files: Files, fields: Record<string, string | boolean> = {}) {
    const paths = Object.fromEntries(Object.entries(files).map(([name, data]) => [`C:\\Photos\\${name}`, data]));
    const page = await (await start(paths)).run("Name by date…", ...Object.keys(paths));
    for (const [field, value] of Object.entries(fields)) await page.fill(field, value);
    return page.rows.map((row) => row.slice(0, 2));
}

test("photos are called by the time at which they were taken", async () => {
    const files = { "C:\\DSC_2.JPG": takenAt("2026:05:03 07:14:09"), "C:\\DSC_1.JPG": takenAt("2025:12:24 18:00:00") };
    const glint = await start(files);
    const page = await glint.run("Name by date…", ...Object.keys(files));
    assert.deepEqual(page.rows, [
        ["DSC_1.JPG", "2025-12-24 18.00.00.JPG"],
        ["DSC_2.JPG", "2026-05-03 07.14.09.JPG"],
    ]);
    await page.press("Rename 2 files");
    assert.deepEqual(glint.paths, ["C:\\2025-12-24 18.00.00.JPG", "C:\\2026-05-03 07.14.09.JPG"]);
    assert.deepEqual(
        [glint.plans[0].title, page.notices, page.isOpen],
        ["Name 2 files by date", ["2 files are renamed"], false],
    );
});

test("the names have the shape that the person chooses", async () => {
    const files = { "b.jpg": PHOTO, "a.jpg": takenAt("2026:05:03 07:00:00"), "c.jpg": takenAt("2026:05:04 10:00:00") };
    const shapes = {
        "2026-05-03 07.00.00": ["2026-05-03 07.00.00", "2026-05-03 07.14.09", "2026-05-04 10.00.00"],
        "2026-05-03_07-00-00": ["2026-05-03_07-00-00", "2026-05-03_07-14-09", "2026-05-04_10-00-00"],
        "20260503_070000": ["20260503_070000", "20260503_071409", "20260504_100000"],
        // The photos of each day are counted.
        "2026-05-03 001": ["2026-05-03 001", "2026-05-03 002", "2026-05-04 001"],
    };
    for (const [label, names] of Object.entries(shapes)) {
        const rows = await namesFor(files, { pattern: label });
        assert.deepEqual(
            rows,
            ["a", "b", "c"].map((name, at) => [`${name}.jpg`, `${names[at]}.jpg`]),
        );
    }
});

test("the old name can stay behind the time, or other words stand there", async () => {
    const files = { "Harbor.jpg": PHOTO };
    assert.deepEqual(await namesFor(files, { behind: "old" }), [["Harbor.jpg", "2026-05-03 07.14.09 Harbor.jpg"]]);
    const words = { behind: "words", words: ' At the "harbor": day 1/2 ' };
    // What no name can have is left out.
    assert.deepEqual(await namesFor(files, words), [["Harbor.jpg", "2026-05-03 07.14.09 At the harbor day 12.jpg"]]);
    // A name that has the time already gets the new shape, and doesn't have it twice.
    const named = { "2026-05-03 07.14.09 Harbor.jpg": PHOTO };
    assert.deepEqual(await namesFor(named, { behind: "old", pattern: "digits" }), [
        ["2026-05-03 07.14.09 Harbor.jpg", "20260503_071409 Harbor.jpg"],
    ]);
});

test("a very long name is shortened, but no emoji is cut in half", async () => {
    const [[, name]] = await namesFor({ "a.jpg": PHOTO }, { behind: "words", words: "word".repeat(100) });
    assert.equal(name, `2026-05-03 07.14.09 ${"word".repeat(45)}.jpg`);
    const emoji = { pattern: "count", behind: "words", words: "\u{1f600}".repeat(200) };
    assert.deepEqual(await namesFor({ "a.jpg": PHOTO }, emoji), [
        ["a.jpg", `2026-05-03 001 ${"\u{1f600}".repeat(92)}.jpg`],
    ]);
});

test("photos of the same second get a number, in the order of their names", async () => {
    const files = { "IMG_10.jpg": PHOTO, "IMG_9.jpg": PHOTO, "IMG_11.jpg": PHOTO };
    assert.deepEqual(await namesFor(files), [
        ["IMG_9.jpg", "2026-05-03 07.14.09.jpg"],
        ["IMG_10.jpg", "2026-05-03 07.14.09 (2).jpg"],
        ["IMG_11.jpg", "2026-05-03 07.14.09 (3).jpg"],
    ]);
});

test("photos of a burst are in the order in which they were taken", async () => {
    const shotAt = (part: string) => {
        const shot = { [TAG.taken]: text("2026:05:03 07:14:09"), [TAG.takenPart]: text(part) };
        return jpegOf([exifSegment(exifOf({ [TAG.shot]: shot }))]);
    };
    const inXmp = jpegOf([xmpSegment(xmpOf("", `exif:DateTimeOriginal="2026-05-03T07:14:09.5+02:00"`))]);
    assert.deepEqual(await namesFor({ "a.jpg": shotAt("90"), "b.jpg": inXmp, "c.jpg": shotAt("10") }), [
        ["c.jpg", "2026-05-03 07.14.09.jpg"],
        ["b.jpg", "2026-05-03 07.14.09 (2).jpg"],
        ["a.jpg", "2026-05-03 07.14.09 (3).jpg"],
    ]);
});

test("a photo, its raw file and what programs keep beside it are called the same", async () => {
    const raw = exifOf({ [TAG.shot]: { [TAG.taken]: text("2026:05:03 07:14:09") } });
    const files = {
        "IMG_1.CR2": raw,
        "IMG_1.JPG": PHOTO,
        "IMG_1.xmp": "<xmp/>",
        "IMG_1.CR2.xmp": "<xmp/>",
        "IMG_2.JPG": PHOTO,
    };
    assert.deepEqual(await namesFor(files), [
        ["IMG_1.CR2", "2026-05-03 07.14.09.CR2"],
        ["IMG_1.JPG", "2026-05-03 07.14.09.JPG"],
        ["IMG_1.xmp", "2026-05-03 07.14.09.xmp"],
        ["IMG_1.CR2.xmp", "2026-05-03 07.14.09.CR2.xmp"],
        ["IMG_2.JPG", "2026-05-03 07.14.09 (2).JPG"],
    ]);
});

test("photos that have these names already keep them", async () => {
    const files = { "C:\\2026-05-03 07.14.09.jpg": PHOTO, "C:\\2026-05-03 07.14.09 (2).jpg": PHOTO };
    const page = await (await start(files)).run("Name by date…", ...Object.keys(files));
    assert.deepEqual([page.rows, page.texts], [[], ["All of them have these names already"]]);
    await assert.rejects(page.press("Rename 0 files"), /can't be pressed/);
    // A new one gets the next number that is free.
    const names = Object.fromEntries(Object.keys(files).map((path) => [path.slice(3), PHOTO]));
    assert.deepEqual(await namesFor({ ...names, "IMG_1.jpg": PHOTO }), [["IMG_1.jpg", "2026-05-03 07.14.09 (3).jpg"]]);
});

test("no photo gets the name that another one still has", async () => {
    // The first one is named wrongly, by the time of the second.
    const files = { "C:\\2026-05-03 07.14.09.jpg": takenAt("2026:05:03 06:00:00"), "C:\\b.jpg": PHOTO };
    const glint = await start(files);
    const page = await glint.run("Name by date…", ...Object.keys(files));
    await page.press("Rename 2 files");
    const read = (path: string) => glint.bytes(path);
    assert.deepEqual(read("C:\\2026-05-03 06.00.00.jpg"), files["C:\\2026-05-03 07.14.09.jpg"]);
    assert.deepEqual(read("C:\\2026-05-03 07.14.09 (2).jpg"), PHOTO);
});

test("photos that don't say their time get the date of the file, when that is wanted", async () => {
    const files = {
        "scan.jpg": fileFrom(2026, 4, 6, 10, 17, 12),
        "tagged.jpg": takenAt("2026:05:07 11:18:13"),
        // The date of a file that a program keeps beside a photo is later than that of the photo.
        "noted.jpg": fileFrom(2026, 4, 8, 12, 19, 14),
        "noted.xmp": { data: "<xmp/>", modified: new Date(2026, 6, 1) },
    };
    assert.deepEqual(await namesFor(files), [["tagged.jpg", "2026-05-07 11.18.13.jpg"]]);
    assert.deepEqual(await namesFor(files, { lenient: true }), [
        ["scan.jpg", "2026-05-06 10.17.12.jpg"],
        ["tagged.jpg", "2026-05-07 11.18.13.jpg"],
        ["noted.jpg", "2026-05-08 12.19.14.jpg"],
        ["noted.xmp", "2026-05-08 12.19.14.xmp"],
    ]);
});

test("the names that phones and other programs give say when a photo was taken", async () => {
    const said: Record<string, string> = {
        "20260503_071409": "2026-05-03 07.14.09",
        "20260503071410": "2026-05-03 07.14.10",
        IMG_20260503_071411: "2026-05-03 07.14.11",
        PXL_20260503_071412123: "2026-05-03 07.14.12",
        "Screenshot_20260503-071413": "2026-05-03 07.14.13",
        "Screenshot 2026-05-03 at 07.14.14": "2026-05-03 07.14.14",
        "Screenshot 2026-05-03 071415": "2026-05-03 07.14.15",
        "signal-2026-05-03-07-14-16-123": "2026-05-03 07.14.16",
        "photo_2026-05-03_07-14-17 (2)": "2026-05-03 07.14.17",
        // Those that say only the day, and what else is behind it.
        "IMG-20260504-WA0012": "2026-05-04 00.00.00",
        "2026-05-05-0012": "2026-05-05 00.00.00",
        "1975-08-01 Grandma": "1975-08-01 00.00.00",
        "20260506_993412": "2026-05-06 00.00.00",
        "scan 2 (2026.05.07)": "2026-05-07 00.00.00",
        // Numbers that are something else.
        "12345678": "2027-01-01 10.00.00",
        "120260503": "2027-01-02 10.00.00",
        "2026050312345": "2027-01-03 10.00.00",
        "2026-02-30": "2027-01-04 10.00.00",
    };
    const files: Files = {};
    let day = 1;
    for (const [name, then] of Object.entries(said)) {
        files[`${name}.jpg`] = fileFrom(2027, 0, then.startsWith("2027") ? day++ : 9, 10, 0, 0);
    }
    const names = Object.fromEntries(await namesFor(files, { lenient: true }));
    assert.deepEqual(
        names,
        Object.fromEntries(Object.entries(said).map(([name, then]) => [`${name}.jpg`, `${then}.jpg`])),
    );
});

test("the page says how many photos have no time, and where the times come from", async () => {
    const files = {
        "C:\\a.jpg": PHOTO,
        "C:\\IMG_20260504_080000.jpg": jpegOf([jfif()]),
        "C:\\c.jpg": fileFrom(2026, 4, 5, 9, 0, 0),
    };
    const page = await (await start(files)).run("Name by date…", ...Object.keys(files));
    assert.deepEqual(page.texts, ["2 photos don't say when they were taken"]);
    const [, name] = Object.keys(files);
    assert.deepEqual((await (await start(files)).run("Name by date…", name)).texts, [
        "1 photo doesn't say when it was taken",
    ]);
    await page.fill("Use another date for them", true);
    assert.deepEqual(
        page.rows.map((row) => row[2]),
        ["Photo", "Name of the file", "Date of the file"],
    );
});

test("in the empty space of a folder, all of its own photos are named", async () => {
    const files = {
        "C:\\Photos\\a.jpg": PHOTO,
        "C:\\Photos\\._a.jpg": { data: "of a Mac", isHidden: true },
        "C:\\Photos\\list.txt": "a.jpg",
        "C:\\Photos\\Old\\b.jpg": PHOTO,
        "C:\\b.xmp": "text",
    };
    const glint = await start(files);
    const page = await glint.run("Name by date…", "C:\\Photos");
    assert.deepEqual([page.rows, page.texts], [[["a.jpg", "2026-05-03 07.14.09.jpg"]], []]);
    await assert.rejects(glint.run("Name by date…", "C:\\b.xmp"), {
        message: "“b.xmp” isn't a photo that can be read here",
    });
});

test("photos from several folders are told apart by the folders that they are in", async () => {
    const files = { "C:\\Trip\\a.jpg": PHOTO, "C:\\Trip\\Sent\\a.jpg": PHOTO, "D:\\a.jpg": PHOTO };
    const glint = await start(files);
    const namesOf = async (...paths: string[]) => (await glint.run("Name by date…", ...paths)).rows.map(([now]) => now);
    assert.deepEqual(await namesOf("C:\\Trip\\a.jpg", "C:\\Trip\\Sent"), ["a.jpg", "Sent\\a.jpg"]);
    assert.deepEqual(await namesOf("C:\\Trip\\Sent"), ["a.jpg"]);
    assert.deepEqual(await namesOf("C:\\Trip\\a.jpg", "D:\\a.jpg"), ["C:\\Trip\\a.jpg", "D:\\a.jpg"]);
});

test("nothing is renamed when the person doesn't agree", async () => {
    const glint = await start({ "C:\\a.jpg": PHOTO }, () => false);
    const page = await glint.run("Name by date…", "C:\\a.jpg");
    await page.press("Rename 1 file");
    assert.deepEqual([glint.paths, page.isOpen, page.notices], [["C:\\a.jpg"], true, []]);
    assert.deepEqual(glint.plans[0].title, "Name 1 file by date");
});
