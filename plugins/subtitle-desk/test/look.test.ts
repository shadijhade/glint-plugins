// The preview and the column.

import assert from "node:assert/strict";
import { test } from "node:test";
import { FILM, opened, SRT, VTT } from "./made.ts";

test("the preview has the subtitles as they are read, with what is wrong", async () => {
    const page = await (await opened({ [FILM]: SRT })).preview("Cues", FILM);
    assert.deepEqual(page.rows, [
        [1, "00:00:01.000", 3, "Hello there", { chip: "Overlaps the next", tone: "warn" }],
        [2, "00:00:03.000", 2, "How are you? / Fine & well", null],
        [3, "00:00:11.000", 0.5, "This is far too much for half a second", { chip: "Too fast to read", tone: "warn" }],
    ]);
    // The dots have a \ before them, as what is said here is no Markdown.
    assert.match(page.texts[0], /^3 subtitles\W+2 have a problem/);
});

test("it is in German, too", async () => {
    const page = await (await opened({ [FILM]: SRT }, "de")).preview("Cues", FILM);
    assert.match(page.texts[0], /^3 Untertitel\W+2 haben ein Problem/);
    assert.equal(page.rows[0][4].chip, "Überschneidet den nächsten");
});

test("an empty file and a broken one say so", async () => {
    const glint = await opened({ [FILM]: "", "C:\\a.vtt": "Hello", "C:\\b.ass": new Uint8Array([1, 0, 0, 2]) });
    assert.deepEqual((await glint.preview("Cues", FILM)).texts, ["There are no subtitles in it"]);
    await assert.rejects(glint.preview("Cues", "C:\\a.vtt"), /doesn't begin with WEBVTT/);
    await assert.rejects(glint.preview("Cues", "C:\\b.ass"), /There is no text in it/);
});

test("a table of very many has the first ones", async () => {
    const many = Array.from({ length: 5001 }, () => "00:00:01,000 --> 00:00:02,000\na\n").join("\n");
    const page = await (await opened({ [FILM]: many })).preview("Cues", FILM);
    assert.equal(page.rows.length, 5000);
    assert.match(page.texts[0], /^5\W+001 subtitles/);
});

test("the column counts, and stays empty for what is broken or too large", async () => {
    const glint = await opened({
        [FILM]: SRT,
        "C:\\a.VTT": VTT,
        "C:\\b.srt": "broken",
        "C:\\c.srt": `${SRT}${" ".repeat(2 << 20)}`,
        "C:\\d.srt": new TextEncoder().encode(SRT.replace("Hello", "\u00a1Hola!")),
    });
    const count = async (path: string) => (await glint.columns(path)).Subtitles;
    assert.equal(await count(FILM), 3);
    assert.equal(await count("C:\\a.VTT"), 2);
    assert.equal(await count("C:\\b.srt"), null);
    assert.equal(await count("C:\\c.srt"), null);
    assert.equal(await count("C:\\d.srt"), 3);
    assert.equal(glint.reads["C:\\c.srt"] ?? 0, 0);
});
