import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";

test("there is a square for each color, and nothing for a file without one", async () => {
    const files = {
        "C:\\sea.gpl": "GIMP Palette\nName: Sea\nColumns: 3\n#\n  0  20 255\tDeep\n240 240 230\tSand\n 90 200 210\n",
        "C:\\none.gpl": "GIMP Palette\nName: None\n",
        "C:\\many.gpl": "1 2 3 Dark\n".repeat(1000),
    };
    const glint = await startGlint({ plugin, manifest, files });
    const svgOf = async (path: string) => new TextDecoder().decode((await glint.thumbnail(path))?.data);
    const sea = await svgOf("C:\\sea.gpl");
    assert.deepEqual(
        Array.from(sea.matchAll(/x="(\d)" y="(\d)" .*? fill="(.*?)"/g), ([, ...square]) => square),
        [
            ["0", "0", "rgb(0,20,255)"],
            ["1", "0", "rgb(240,240,230)"],
            ["0", "1", "rgb(90,200,210)"],
        ],
    );
    assert.match(sea, /viewBox="0 0 2 2"/);
    assert.match(await svgOf("C:\\many.gpl"), /viewBox="0 0 8 8"/);
    assert.equal(await glint.thumbnail("C:\\none.gpl"), undefined);
});
