import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";

test("the sample rate is that of the file", async () => {
    const head = new Uint8Array(44);
    new DataView(head.buffer).setUint32(24, 44_100, true);
    const glint = await startGlint({ plugin, manifest, files: { "C:\\a.wav": head, "C:\\b.wav": "" } });
    assert.deepEqual(await glint.columns("C:\\a.wav"), { "Sample rate": 44_100 });
    assert.deepEqual(await glint.columns("C:\\b.wav"), { "Sample rate": null });
});
