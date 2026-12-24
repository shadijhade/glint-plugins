import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";

test("Glint wears the idea that is pressed, with the color that is mixed", async () => {
    const theme = { glint: "theme" as const, version: 1, name: "Mine", style: { density: "compact" } };
    const glint = await startGlint({ plugin, manifest, look: { theme, isDark: true } });
    const page = await glint.place("Looks");
    await page.fill("What is selected", "#1d4ed8");
    assert.deepEqual(glint.look.theme.style, { density: "compact", dark: { accent: "#1d4ed8" } });

    const [first, second] = page.tiles.map(({ title }) => title);
    await page.tick(1);
    assert.equal(glint.look.theme.name, second);
    await page.press("Other ideas");
    assert.notEqual(page.tiles[0].title, first);
    await page.press("Save");
    assert.equal(glint.look.saved[0].name, second);
    assert.deepEqual(page.notices, [`Saved as “${second}”`]);
});
