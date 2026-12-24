// What the person takes along goes where they say: the colors for another program, and the theme as a poster. Its text
// can be written anew, and is worn as soon as it is one.

import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import plugin from "../main.ts";
import { plain, type Theme, withColors } from "../making/theme.ts";
import manifest from "../plugin.json" with { type: "json" };
import { begun } from "./begun.ts";

const TIDE: Theme = withColors(plain(), false, { accent: "#1f5f8a", sheet: "#fdfeff" });

/** The tab to save and share on, with a theme that is called "Low Tide". The person picks `folder` when they are asked. */
async function finishing(folder: string | null) {
    const glint = await startGlint({
        plugin,
        manifest,
        stored: { tab: "finish" },
        files: { "C:\\Out\\": null },
        picks: [folder],
        look: { theme: TIDE },
    });
    const page = await glint.place("Theme Studio");
    await page.fill("Name", "Low Tide");
    return { glint, page };
}

test("another program gets the colors as a file of its own, where the person says", async () => {
    const { glint, page } = await finishing("C:\\Out");
    await page.press("For other programs");
    await page.fill("Program", "vscode");
    await page.press("Save the file");
    const theme = JSON.parse(glint.text("C:\\Out\\Low Tide color-theme.json"));
    assert.equal(theme.name, "Low Tide");
    assert.equal(theme.colors["editor.background"], "#fdfeff");
    await page.press("Copy it");
    assert.deepEqual(JSON.parse(glint.copied[0]), theme);
});

test("nothing is written where the person picks no folder", async () => {
    const { glint, page } = await finishing(null);
    const before = glint.paths;
    await page.press("For other programs");
    await page.press("Save the file");
    assert.deepEqual(glint.paths, before);
    assert.deepEqual(page.notices, []);
});

test("a poster is saved in the shape that is seen", async () => {
    const { glint, page } = await finishing("C:\\Out");
    await page.press("A poster of it");
    await page.fill("Shape", "tall");
    await page.press("Save it as a drawing");
    assert.match(glint.text("C:\\Out\\Low Tide.svg"), /^<svg [^>]*width="1080" height="1350"/);
});

test("a text is worn as soon as it is a theme, and until then it says what is wrong", async () => {
    const { glint, page } = await begun({ theme: TIDE }, "finish");
    const field = "The text of the theme";
    await page.press("As a text");
    const text = page.fields[field];
    await page.fill(field, "{}");
    assert.equal(glint.look.theme.style?.light?.accent, "#1f5f8a");
    assert.ok(page.blocks.flatMap(({ form }) => form ?? []).find(({ id }) => id === field)?.wrong);
    await page.fill(field, text.replace("#1f5f8a", "#8a5a1f"));
    assert.equal(glint.look.theme.style?.light?.accent, "#8a5a1f");
    await page.press("Undo");
    assert.equal(glint.look.theme.style?.light?.accent, "#1f5f8a");
});
