// The converter, used as a person does.

import assert from "node:assert/strict";
import { test } from "node:test";
import { ASS, opened, SRT, VTT } from "./made.ts";

const COMMAND = "Convert subtitles…";

test("many files are converted, and those that fail are told with the reason", async () => {
    const glint = await opened({
        "C:\\a.srt": SRT,
        "C:\\b.vtt": VTT,
        "C:\\c.vtt": { fails: "Access is denied" },
        "C:\\d.ass": ASS,
        "C:\\e.vtt": "broken",
        "C:\\f.vtt": "WEBVTT",
    });
    const page = await glint.run(COMMAND, ...glint.paths.filter((path) => /\.\w+$/.test(path)));
    assert.ok(page.texts.includes("1 file has this format already"));
    await page.press("Convert 5 files");
    assert.match(glint.text("C:\\b.srt"), /^1\r\n00:00:01,000 --> 00:00:04,000\r\nHello <i>there<\/i>\r\n\r\n2\r\n/);
    assert.match(glint.text("C:\\d.srt"), /<i>Hello,<\/i> you\r\nthere\r\n[^]*\r\nBox\r\n$/);
    const { rows } = page.list("failed");
    assert.deepEqual(
        rows.map(([file]) => file),
        ["c.vtt", "e.vtt", "f.vtt"],
    );
    assert.match(rows[0][1], /Access is denied/);
    assert.match(rows[1][1], /WEBVTT/);
    assert.ok(page.texts.includes("2 files are written"));
    // Those that failed can be tried again.
    glint.add("C:\\c.vtt", VTT);
    await page.press("Convert 3 files");
    assert.equal(glint.text("C:\\c.srt"), glint.text("C:\\b.srt"));
});

test("after a stop it goes on with the rest", async () => {
    const paths = ["C:\\1.srt", "C:\\2.srt", "C:\\3.srt"];
    const glint = await opened(Object.fromEntries(paths.map((path) => [path, SRT])));
    const page = await glint.run(COMMAND, ...paths);
    page.stop(({ done }) => done === 1);
    await page.press("Convert 3 files").catch(() => {});
    assert.deepEqual([glint.has("C:\\1.vtt"), glint.has("C:\\2.vtt")], [true, false]);
    await page.press("Convert 2 files");
    assert.ok(glint.has("C:\\3.vtt"));
    assert.ok(!glint.has("C:\\1 (2).vtt"));
    assert.ok(page.texts.includes("3 files are written"));
    // Another format begins anew.
    await page.fill("to", "ass");
    await page.press("Convert 3 files");
    assert.match(glint.text("C:\\1.ass"), /Dialogue: 0,0:00:01\.00,0:00:04\.00,Default,,0,0,0,,Hello \{\\i1\}there\r\n/);
});

test("in German its buttons and reasons are German", async () => {
    const glint = await opened({ "C:\\a.vtt": "x", "C:\\b.srt": "x" }, "de");
    const page = await glint.run(COMMAND, "C:\\a.vtt", "C:\\b.srt");
    await page.press("1 Datei umwandeln");
    assert.match(page.list("failed").rows[0][1], /beginnt nicht mit WEBVTT/);
});
