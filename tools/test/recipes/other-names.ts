import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";

test("the names are in small letters once the person agrees", async () => {
    const files = { "C:\\One.TXT": "1", "C:\\two.txt": "2" };
    const glint = await startGlint({ plugin, manifest, files });
    await glint.run("Names in small letters…", "C:\\One.TXT", "C:\\two.txt");
    assert.deepEqual(glint.paths.toSorted(), ["C:\\one.txt", "C:\\two.txt"]);
    assert.equal(glint.plans[0].steps.length, 1);
    await assert.rejects(glint.run("Names in small letters…", "C:\\two.txt"), /in small letters already/);
});
