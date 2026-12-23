import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";

test("each line stands with its moment", async () => {
    const text =
        "1\r\n00:00:01,000 --> 00:00:02,000\r\nGood\r\nmorning\r\n\r\n2\r\n01:01:30,500 --> 01:01:33,000\r\nBye\r\n";
    const glint = await startGlint({ plugin, manifest, files: { "C:\\a.srt": text } });
    const page = await glint.preview("Subtitles", "C:\\a.srt");
    assert.deepEqual(page.rows, [
        [1, "Good morning"],
        [3690.5, "Bye"],
    ]);
});
