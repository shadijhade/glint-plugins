import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";

test("the largest files of the picked folder come first", async () => {
    const files = { "C:\\all\\a.txt": "1", "C:\\all\\in\\b.txt": "four" };
    const glint = await startGlint({ plugin, manifest, files, picks: ["C:\\all"] });
    const page = await glint.place("Largest files");
    assert.deepEqual(page.rows, []);
    assert.match(page.texts[0], /^Pick a folder/);
    await page.press("Pick a folder…");
    assert.deepEqual(page.rows, [
        ["b.txt", "C:\\all\\in", 4],
        ["a.txt", "C:\\all", 1],
    ]);
    await page.open(0);
    assert.deepEqual(glint.revealed, ["C:\\all\\in\\b.txt"]);

    assert.deepEqual(page.menu(0), ["Recycle…"]);
    await page.choose("Recycle…", 0);
    assert.deepEqual(glint.paths, ["C:\\all\\a.txt"]);
    assert.deepEqual(page.rows, [["a.txt", "C:\\all", 1]]);

    // Next time, the folder is still there. A file stays unless the person agrees.
    const again = await startGlint({ plugin, manifest, files, picked: ["C:\\all"], agrees: () => false });
    const next = await again.place("Largest files");
    await next.choose("Recycle…", 0);
    assert.equal(next.rows.length, 2);
});
