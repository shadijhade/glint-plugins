// "Split…": shows which files it will make, and makes them in a new folder.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Glint } from "glint/test";
import { rangesIn, rangesOf } from "../pages/ranges.ts";
import { assertSound, book, desk, textsOn } from "./making.ts";

const REPORT = "C:\\Work\\Report.pdf";

/** The files that were written, by their paths below the folder of the report, each with what is on its pages. */
async function writtenBy(glint: Glint): Promise<Record<string, string[]>> {
    const files: Record<string, string[]> = {};
    for (const path of glint.paths.filter((path) => path.includes("(split)"))) {
        await assertSound(glint.bytes(path));
        files[path.slice("C:\\Work\\".length)] = await textsOn(glint.bytes(path));
    }
    return files;
}

test("each page becomes a file, and the names stand in the order of the pages", async () => {
    const glint = await desk({ files: { [REPORT]: book(10) } });
    const page = await glint.run("Split…", REPORT);
    assert.deepEqual(page.rows.slice(0, 2), [
        ["Report 01.pdf", "1"],
        ["Report 02.pdf", "2"],
    ]);
    assert.ok(page.buttons.includes("Make 10 files"));
    await page.press("Make 10 files");
    const files = await writtenBy(glint);
    assert.equal(Object.keys(files).length, 10);
    assert.deepEqual(files["Report (split)\\Report 10.pdf"], ["Page 10"]);
    assert.ok(!page.isOpen);
});

test("files can have so many pages each, and the last one has what is left", async () => {
    const glint = await desk({ files: { [REPORT]: book(5) } });
    const page = await glint.run("Split…", REPORT);
    await page.fill("How", "count");
    await page.fill("Pages in each file", 2);
    assert.deepEqual(page.rows, [
        ["Report 1-2.pdf", "1-2"],
        ["Report 3-4.pdf", "3-4"],
        ["Report 5.pdf", "5"],
    ]);
    await page.press("Make 3 files");
    assert.deepEqual(await writtenBy(glint), {
        "Report (split)\\Report 1-2.pdf": ["Page 1", "Page 2"],
        "Report (split)\\Report 3-4.pdf": ["Page 3", "Page 4"],
        "Report (split)\\Report 5.pdf": ["Page 5"],
    });
    // An empty field doesn't make endlessly many files.
    const other = await glint.run("Split…", REPORT);
    await other.fill("How", "count");
    await other.fill("Pages in each file", null);
    assert.equal(other.rows.length, 5);
});

test("bookmarks cut a file into chapters with their titles as names, whatever is in these", async () => {
    const objects = {
        30: "<</First 31 0 R/Last 31 0 R/Count 1>>",
        31: "<</Title(The book)/Parent 30 0 R/First 32 0 R/Last 34 0 R/Count 3/Dest[11 0 R/Fit]>>",
        32: '<</Title(1/2: "What?"  )/Parent 31 0 R/Next 33 0 R/Dest[12 0 R/Fit]>>',
        33: "<</Title(...)/Parent 31 0 R/Next 34 0 R/First 35 0 R/Last 35 0 R/Dest[14 0 R/Fit]>>",
        34: "<</Title(Same page)/Parent 31 0 R/Dest[14 0 R/Fit]>>",
        35: "<</Title(Deep)/Parent 33 0 R/Dest[15 0 R/Fit]>>",
    };
    const glint = await desk({ files: { [REPORT]: book(5, { catalog: "/Outlines 30 0 R", objects }) } });
    const page = await glint.run("Split…", REPORT);
    await page.fill("How", "bookmarks");
    // The first level has one bookmark for the whole book, so there are two levels from the beginning.
    assert.equal(page.fields["Levels of bookmarks"], 2);
    assert.deepEqual(page.rows, [
        ["1 The book.pdf", "1"],
        ["2 1 2 What.pdf", "2-3"],
        ["3.pdf", "4-5"],
    ]);
    await page.fill("Levels of bookmarks", 1);
    assert.deepEqual(page.rows, [["1 The book.pdf", "1-5"]]);
    await page.fill("Levels of bookmarks", 3);
    assert.deepEqual(page.rows.at(-1), ["4 Deep.pdf", "5"]);
    await page.fill("Levels of bookmarks", 2);
    await page.press("Make 3 files");
    assert.deepEqual((await writtenBy(glint))["Report (split)\\2 1 2 What.pdf"], ["Page 2", "Page 3"]);
});

test("a title that is too long for a name isn't cut in the middle of an emoji or a letter", async () => {
    // The last three are made of several signs: a flag, a family, and a letter whose accent is one of its own.
    for (const letter of ["📖", "🇯🇴", "👨\u200d👩\u200d👧", "e\u0301"]) {
        const units = `${"A".repeat(79)}${letter} and more`.split("");
        const title = units.map((unit) => unit.charCodeAt(0).toString(16).padStart(4, "0")).join("");
        const objects = { 30: "<</First 31 0 R/Last 31 0 R>>", 31: `<</Title<FEFF${title}>/Dest[11 0 R/Fit]>>` };
        const glint = await desk({ files: { [REPORT]: book(1, { catalog: "/Outlines 30 0 R", objects }) } });
        const page = await glint.run("Split…", REPORT);
        await page.fill("How", "bookmarks");
        assert.deepEqual(page.rows, [[`1 ${"A".repeat(79)}.pdf`, "1"]], letter);
    }
});

test("what stands before the first bookmark is a part too, and without bookmarks nobody is offered them", async () => {
    const objects = { 30: "<</First 31 0 R/Last 31 0 R>>", 31: "<</Title(Chapter)/Dest[13 0 R/Fit]>>" };
    const glint = await desk({
        files: { [REPORT]: book(3, { catalog: "/Outlines 30 0 R", objects }), "C:\\b.pdf": book(1) },
    });
    const page = await glint.run("Split…", REPORT);
    await page.fill("How", "bookmarks");
    assert.deepEqual(page.rows, [
        ["1 Report.pdf", "1-2"],
        ["2 Chapter.pdf", "3"],
    ]);
    const plain = await glint.run("Split…", "C:\\b.pdf");
    await assert.rejects(plain.fill("How", "bookmarks"));
});

test("typed ranges become a file each, and what is wrong with them stands there at once", async () => {
    const glint = await desk({ files: { [REPORT]: book(9) } });
    const page = await glint.run("Split…", REPORT);
    await page.fill("How", "ranges");
    await page.fill("Pages", "8-, 1-3,5");
    assert.deepEqual(
        page.rows.map(([, pages]) => pages),
        ["8-9", "1-3", "5"],
    );
    await page.fill("Pages", "1-3, 12");
    assert.ok(page.texts.includes("There are only 9 pages, and no page 12"));
    await assert.rejects(page.press("Make 1 file"));
});

test("pages can be written in the ways that people write them", () => {
    const pagesIn = (text: string) => rangesIn(text, 9).ranges.map(({ first, last }) => `${first}-${last}`);
    assert.deepEqual(pagesIn(" 1 - 3 ;5,, 8 –"), ["1-3", "5-5", "8-9"]);
    assert.deepEqual(pagesIn("-2, 9"), ["1-2", "9-9"]);
    for (const wrong of ["a", "3-1", "0", "-", "1 2", "1-2-3", "1.5"]) {
        assert.equal(rangesIn(wrong, 9).problem, `“${wrong}” isn't a list of pages. Write it as 1-3, 5, 8-`);
    }
    assert.equal(
        rangesIn("99999999999999999999", 1).problem,
        "There is only one page, and no page 100000000000000000000",
    );
    assert.equal(rangesOf([1, 2, 3, 5, 8, 9, 7]), "1-3, 5, 8-9, 7");
});

test("several files are split into a folder each", async () => {
    const files = { [REPORT]: book(2), "C:\\Work\\Other.pdf": book(1) };
    const glint = await desk({ files });
    const page = await glint.run("Split…", ...Object.keys(files));
    await page.press("Make 3 files");
    assert.deepEqual(Object.keys(await writtenBy(glint)), [
        "Report (split)\\Report 1.pdf",
        "Report (split)\\Report 2.pdf",
        "Other (split)\\Other 1.pdf",
    ]);
});

test("the person can stop halfway, and what is there then is whole", async () => {
    const glint = await desk({ files: { [REPORT]: book(9) } });
    const page = await glint.run("Split…", REPORT);
    page.stop(({ done }) => done === 3);
    await page.press("Make 9 files");
    assert.equal(Object.keys(await writtenBy(glint)).length, 3);
});
