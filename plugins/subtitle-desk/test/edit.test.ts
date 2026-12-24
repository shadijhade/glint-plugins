// The editor, used as a person does.

import assert from "node:assert/strict";
import { test } from "node:test";
import { FILM, opened, SRT } from "./made.ts";

async function editor(data: string | Uint8Array = SRT) {
    const glint = await opened({ [FILM]: data });
    const page = await glint.run("Edit subtitle times…", FILM);
    const begins = () => page.rows.map((row) => row[1]);
    return { glint, page, begins };
}

const FIRST = ["00:00:01.000", "00:00:03.000", "00:00:11.000"];

test("all are moved, or those that are ticked, and undo goes back step by step", async () => {
    const { page, begins } = await editor();
    await page.fill("by", 1.5);
    await page.press("Move 3 subtitles");
    assert.deepEqual(begins(), ["00:00:02.500", "00:00:04.500", "00:00:12.500"]);

    await page.tick(1, 2);
    await page.fill("by", -1);
    await page.press("Move 2 subtitles");
    assert.deepEqual(begins(), ["00:00:02.500", "00:00:03.500", "00:00:11.500"]);
    // They are other rows now, and still ticked.
    assert.deepEqual(page.ticked.cues, [1, 2]);

    await page.press("Undo");
    await page.press("Undo");
    assert.deepEqual(begins(), FIRST);
    await assert.rejects(page.press("Undo"));
});

test("what can't be done changes nothing", async () => {
    const { page, begins } = await editor();
    await assert.rejects(page.press("Move 3 subtitles"), /Type by how much/);
    await page.fill("by", -2);
    await assert.rejects(page.press("Move 3 subtitles"), /Subtitle 1 would begin before the film/);
    await page.tab("Stretch");
    await page.fill("lastTime", "soon");
    await assert.rejects(page.press("Stretch"), /Type a time such as/);
    await page.fill("last", null);
    await assert.rejects(page.press("Stretch"), /no subtitle with this number/);
    assert.deepEqual(begins(), FIRST);
    await assert.rejects(page.press("Undo"));
});

test("they are stretched between two points", async () => {
    const { page, begins } = await editor();
    await page.tab("Stretch");
    assert.equal(page.fields.lastTime, "00:00:11.000");
    await page.fill("last", 2);
    assert.equal(page.fields.lastTime, "00:00:03.000");
    await page.fill("lastTime", "0:05");
    await page.press("Stretch");
    assert.deepEqual(begins(), ["00:00:01.000", "00:00:05.000", "00:00:21.000"]);
});

test("overlaps are put right", async () => {
    const { page } = await editor();
    await page.tab("Overlaps");
    await page.fill("gap", 100);
    await page.press("Put overlaps right");
    assert.deepEqual(page.rows[0].slice(2), [1.9, "Hello there", null]);
    assert.ok(page.texts.includes("1 overlap is put right"));
    await page.press("Put overlaps right");
    assert.ok(page.texts.includes("There are no overlaps"));
});

test("it is saved over the file or beside it, with all else as it was", async () => {
    const { glint, page } = await editor();
    const moved = SRT.replace("00:00:11,000 --> 00:00:11,500", "00:00:12,000 --> 00:00:12,500");
    const isUnsaved = () => page.texts.includes("Your changes aren't saved yet");
    await page.tick(2);
    await page.fill("by", 1);
    await page.press("Move 1 subtitle");
    assert.ok(isUnsaved());
    await page.press("Save beside it");
    assert.equal(glint.text("C:\\film edited.srt"), moved);
    assert.equal(glint.text(FILM), SRT);
    assert.ok(!isUnsaved());
    assert.deepEqual(page.notices, ["Saved as film edited.srt"]);

    // What was saved can be undone, and that is a change again.
    await page.press("Undo");
    assert.ok(isUnsaved());
    await page.fill("by", 1);
    await page.press("Move 1 subtitle");
    await page.press("Save over the file");
    assert.equal(glint.text(FILM), moved);
});

test("an old file is read with other letters, and what was moved stays moved", async () => {
    const cyrillic = new Uint8Array([...new TextEncoder().encode("1\n00:00:01,000 --> 00:00:03,000\n"), 0xc4, 0xe0]);
    const { glint, page, begins } = await editor(cyrillic);
    assert.equal(page.rows[0][3], "Äà");
    await page.fill("by", 1);
    await page.press("Move 1 subtitle");
    await page.fill("letters", "windows-1251");
    assert.equal(page.rows[0][3], "Да");
    assert.deepEqual(begins(), ["00:00:02.000"]);
    await page.press("Save over the file");
    assert.deepEqual([...glint.bytes(FILM).subarray(0, 3)], [0xef, 0xbb, 0xbf]);
    assert.match(glint.text(FILM), /Да\n$/);
    assert.ok(!("letters" in page.fields));
    await page.press("Undo");
    assert.equal(page.rows[0][3], "Да");
});

test("a file without subtitles isn't opened", async () => {
    await assert.rejects(editor(""), /There are no subtitles in it/);
});
