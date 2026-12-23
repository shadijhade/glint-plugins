import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";

test("what isn't finished has a mark", async () => {
    const files = { "C:\\new\\a.zip": "", "C:\\new\\b.zip.part": "" };
    const glint = await startGlint({ plugin, manifest, files });
    const marks = await glint.marks("C:\\new");
    assert.deepEqual(Object.keys(marks), ["b.zip.part"]);
});
