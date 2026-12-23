import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";

test("the ticked pages are written", async () => {
    const files = { "C:\\plan.pdf": { width: 600, height: 800, pages: 3 } };
    const glint = await startGlint({ plugin, manifest, files });
    const page = await glint.run("Pages to pictures…", "C:\\plan.pdf");
    assert.deepEqual(
        page.tiles.map(({ title }) => title),
        ["Page 1", "Page 2", "Page 3"],
    );
    await page.untick(1);
    await page.press("Write them");
    assert.deepEqual(
        glint.paths.filter((path) => path.endsWith(".png")),
        ["C:\\plan 1.png", "C:\\plan 3.png"],
    );
    assert.equal(glint.picture("C:\\plan 3.png").page, 3);
});

test("a page has to be ticked", async () => {
    const glint = await startGlint({ plugin, manifest, files: { "C:\\a.pdf": { width: 600, height: 800 } } });
    const page = await glint.run("Pages to pictures…", "C:\\a.pdf");
    await page.untick(0);
    await assert.rejects(page.press("Write them"), /Tick the pages first/);
});
