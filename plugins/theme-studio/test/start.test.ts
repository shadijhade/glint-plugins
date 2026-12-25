// The tab "Begin": what a press on it makes of the look, and that the rest of the look stays where only a part is asked for.

import assert from "node:assert/strict";
import { test } from "node:test";
import { isSame, plain, styleOf, withColors, withStyle } from "../making/theme.ts";
import { begun } from "./begun.ts";

const RED = { ...withStyle(withColors(plain(), false, { accent: "#c81e1e" }), { corners: "round" }), name: "Red" };

test("a surprise is another whole look on the same side, and can be taken back", async () => {
    const { glint, page } = await begun({ theme: RED, isDark: true });
    await page.press("Surprise me");
    assert.ok(!isSame(glint.look.theme, RED));
    assert.notEqual(glint.look.theme.name, "Red");
    assert.equal(glint.look.isDark, true);
    await page.press("Undo");
    assert.ok(isSame(glint.look.theme, RED));
});

test("where only a part is to be another one, the rest stays", async () => {
    const { glint, page } = await begun({ theme: RED });
    await page.press("Other colors");
    assert.notEqual(styleOf(glint.look.theme).light?.accent, "#c81e1e");
    assert.equal(styleOf(glint.look.theme).corners, "round");
    await page.press("Undo");
    await page.press("Other shapes and letters");
    assert.equal(styleOf(glint.look.theme).light?.accent, "#c81e1e");
    assert.notEqual(styleOf(glint.look.theme).corners, "round");
});

test("a right click takes one part of an idea, and the rest stays", async () => {
    const { glint, page } = await begun({ theme: RED });
    assert.ok(page.list("ideas").menu(0).includes("Only its colors"));
    await page.list("ideas").choose("Only its colors", 0);
    assert.notEqual(styleOf(glint.look.theme).light?.accent, "#c81e1e");
    assert.equal(styleOf(glint.look.theme).corners, "round");
    assert.ok(!page.list("ideas").menu(0).includes("Only its colors"), "it has them now");
    await page.list("ideas").choose("Only its shapes", 0);
    await page.press("Undo");
    await page.press("Undo");
    assert.ok(isSame(glint.look.theme, RED));
});

test("a press puts an idea on, and there are more that are like it", async () => {
    const { glint, page } = await begun({ theme: RED });
    const before = page.tiles.map(({ title }) => title);
    await page.list("ideas").tick(1);
    assert.equal(glint.look.theme.name, before[1]);
    assert.deepEqual(page.list("ideas").ticked, [1]);
    const idea = glint.look.theme;
    await page.press("More like this");
    assert.ok(isSame(glint.look.theme, idea));
    assert.equal(page.tiles.length, before.length);
    await page.list("ideas").tick(0);
    assert.ok(!isSame(glint.look.theme, idea));
    await page.press("Six others");
    assert.notDeepEqual(
        page.tiles.map(({ title }) => title),
        before,
    );
});

test("a theme that is there is found by a word and put on", async () => {
    const shared = [
        { ...withColors(plain(), false, { window: "#cfe6f0" }), name: "Tide", author: "Mara", tags: ["sea"] },
        { ...withColors(plain(), true, { window: "#101820" }), name: "Harbor", author: "Élan", mode: "dark" as const },
    ];
    const { glint, page } = await begun({ saved: [RED], shared });
    await page.press("A theme");
    assert.deepEqual(page.texts, ["### Yours", "### From others"]);
    await page.fill("Find a theme", "elan har");
    assert.deepEqual(page.texts, ["### From others"]);
    await page.list("shared").tick(0);
    assert.equal(glint.look.theme.name, "Harbor");
    assert.equal(glint.look.isDark, true);
    await page.fill("Find a theme", "nothing like it");
    assert.deepEqual(page.texts, ["Nothing matches that"]);
    await page.press("Back");
    assert.equal(page.openTab, "Begin");
});
