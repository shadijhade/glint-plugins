import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";

test("the lines are counted, in words of the person", async () => {
    const files = { "C:\\a.txt": "one\ntwo", "C:\\b.txt": "three" };
    const count = async (language: string, ...paths: string[]) => {
        const glint = await startGlint({ plugin, manifest, files, language });
        return (await glint.run("Count lines", ...paths)).texts;
    };
    assert.deepEqual(await count("de", "C:\\a.txt", "C:\\b.txt"), ["3 Zeilen"]);
    assert.deepEqual(await count("en", "C:\\b.txt"), ["1 line"]);
});
