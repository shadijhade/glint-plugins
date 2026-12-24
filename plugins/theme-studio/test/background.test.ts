// The tab "Background": that a drawing goes on and can be taken back, and that its sliders are found again.

import assert from "node:assert/strict";
import { test } from "node:test";
import { isSame, plain, styleOf, withStyle } from "../making/theme.ts";
import { bare } from "../pages/background/small.ts";
import { begun, listOf } from "./begun.ts";

/** The studio with the second drawing for the window on it, and the tab behind the page of that drawing. */
async function withDrawing() {
    const { glint, page } = await begun({}, "background");
    await listOf(page, "makers-scene").tick(1);
    const { title } = page;
    const drawing = styleOf(glint.look.theme).drawings?.scene;
    await page.press("Back");
    return { glint, page, title, drawing };
}

test("a drawing goes on where it is for, and can be taken back", async () => {
    const { glint, page } = await begun({}, "background");
    for (const [label, use] of Object.entries({ Window: "scene", Pattern: "pattern", Header: "head" })) {
        await page.tab(label);
        const before = glint.look.theme;
        await listOf(page, `makers-${use}`).tick(0);
        assert.ok(styleOf(glint.look.theme).drawings?.[use]?.startsWith("<svg"), label);
        await page.press("Back");
        assert.deepEqual(listOf(page, `makers-${use}`).ticked, [0], label);
        await page.press("Undo");
        assert.ok(isSame(glint.look.theme, before), label);
    }
});

test("a drawing that was taken back is not ticked any more, and no other press puts it on again", async () => {
    const { glint, page } = await begun({}, "background");
    await listOf(page, "makers-scene").tick(1);
    await page.press("Undo");
    await page.press("Back");
    assert.deepEqual(listOf(page, "makers-scene").ticked, []);
    await page.press("Show all");
    assert.equal(styleOf(glint.look.theme).drawings, undefined);
});

test("the sliders of a drawing are there again for as long as it is on", async () => {
    const { glint, page, title, drawing } = await withDrawing();
    await page.press("Adjust the drawing");
    assert.equal(page.title, title);
    await page.press("Back");
    await glint.wear(withStyle(glint.look.theme, { corners: "round" }));
    assert.ok(page.buttons.includes("Adjust the drawing"));
    await glint.wear(withStyle(plain(), { scene: "own", drawings: { scene: "<svg/>" } }));
    assert.ok(!page.buttons.includes("Adjust the drawing"));
    await page.press("Undo");
    assert.equal(styleOf(glint.look.theme).drawings?.scene, drawing);
    assert.ok(page.buttons.includes("Adjust the drawing"));
});

test("a tile shows what is behind the window, or behind the name where it is for that", () => {
    const drawings = { header: "<svg/>", scene: "<svg/>" };
    const theme = withStyle(plain(), {
        headCover: "scene",
        drawings: { ...drawings, head: "<svg/>", "head-dark": "<svg/>" },
    });
    const { headCover, drawings: seen } = styleOf(bare(theme));
    assert.deepEqual([headCover, seen], ["none", drawings]);
    assert.equal(styleOf(bare(theme, "head")).drawings.head, "<svg/>");
});

test("there are more kinds of drawings than are seen at first", async () => {
    const { page } = await begun({}, "background");
    const few = listOf(page, "makers-scene").tiles.length;
    await page.press("Show all");
    assert.ok(listOf(page, "makers-scene").tiles.length > few);
    await page.press("Show fewer");
    assert.equal(listOf(page, "makers-scene").tiles.length, few);
});
