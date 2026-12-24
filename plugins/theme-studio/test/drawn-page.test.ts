// The page of a drawing: that its sliders and "Another one" change the drawing in the look, and that a drag is one step.

import assert from "node:assert/strict";
import { test } from "node:test";
import { isSame, styleOf, withStyle } from "../making/theme.ts";
import { begun, listOf } from "./begun.ts";

/** The page of a drawing for the window. `drawing` is what the window has of it. */
async function opened() {
    const { glint, page } = await begun({}, "background");
    const before = glint.look.theme;
    await listOf(page, "makers-scene").tick(0);
    return { glint, page, before, drawing: () => styleOf(glint.look.theme).drawings?.scene };
}

test("the drawing follows its sliders, and a drag is one step", async () => {
    const { page, drawing } = await opened();
    const first = drawing();
    const [[id, value]] = Object.entries(page.fields);
    for (const step of [1, 2, 3]) await page.fill(id, Number(value) - step);
    assert.notEqual(drawing(), first);
    await page.press("Undo");
    assert.equal(drawing(), first);
    assert.equal(page.fields[id], value);
});

test("its page is still called after it once the drawing before it is back", async () => {
    const { page } = await opened();
    await page.press("Back");
    await listOf(page, "makers-scene").tick(1);
    const { title } = page;
    await page.press("Undo");
    assert.equal(page.title, title);
});

test("another drawing keeps what the sliders say, and one of the others can be had", async () => {
    const { page, drawing } = await opened();
    const [[id, value]] = Object.entries(page.fields);
    await page.fill(id, Number(value) - 1);
    const first = drawing();
    await page.press("Another one");
    const second = drawing();
    assert.notEqual(second, first);
    assert.equal(page.fields[id], Number(value) - 1);
    assert.equal(page.list("others").tiles.length, 6);
    await page.list("others").tick(3);
    assert.notEqual(drawing(), second);
    assert.deepEqual(page.list("others").ticked, [3]);
});

test("what is changed elsewhere stays when a slider is moved after it", async () => {
    const { glint, page, before } = await opened();
    await glint.wear(withStyle(glint.look.theme, { corners: "round" }));
    const [[id, value]] = Object.entries(page.fields);
    await page.fill(id, Number(value) - 1);
    assert.equal(styleOf(glint.look.theme).corners, "round");
    assert.ok(!isSame(glint.look.theme, before));
});
