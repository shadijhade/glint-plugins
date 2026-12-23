import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";

test("the files are in one, in their order", async () => {
    const files = { "C:\\b.txt": "two", "C:\\a.txt": "one", "C:\\Joined.txt": "mine" };
    const glint = await startGlint({ plugin, manifest, files });
    await glint.run("Join into one file", "C:\\b.txt", "C:\\a.txt");
    assert.equal(glint.text("C:\\Joined (2).txt"), "two\none");
    assert.equal(glint.text("C:\\Joined.txt"), "mine");
    assert.deepEqual(glint.revealed, ["C:\\Joined (2).txt"]);
});
