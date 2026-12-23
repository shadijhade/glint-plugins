import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";

test("the smaller pictures are next to the others", async () => {
    const files = { "C:\\cat.png": { width: 4000, height: 3000 } };
    const glint = await startGlint({ plugin, manifest, files });
    const page = await glint.run("Make smaller…", "C:\\cat.png");
    await page.fill("Width", 800);
    await page.press("Write");
    assert.ok(glint.paths.includes("C:\\cat small.jpg"));
    assert.deepEqual(page.notices, ["The picture is written"]);
    assert.equal(page.isOpen, false);
});
