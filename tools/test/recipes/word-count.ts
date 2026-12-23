import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";

test("the words of each file are in its row", async () => {
    const files = { "C:\\a.txt": "one two\n three ", "C:\\b.md": "" };
    const glint = await startGlint({ plugin, manifest, files });
    const page = await glint.run("Count words", "C:\\a.txt", "C:\\b.md");
    assert.deepEqual(page.rows, [
        ["a.txt", 3],
        ["b.md", 0],
    ]);
});
