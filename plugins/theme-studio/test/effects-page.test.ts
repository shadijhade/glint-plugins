// The tab "Effects": what a press and a drag make of the look, how it is taken off and taken back, and that nothing is
// lost that was changed elsewhere meanwhile.

import assert from "node:assert/strict";
import { test } from "node:test";
import { isSame, plain, styleOf, withColors, withStyle } from "../making/theme.ts";
import { begun } from "./begun.ts";

const RED = withColors(plain(), false, { accent: "#c81e1e" });

/** The page with "At dusk" on it, and "Cooler" from the next group. */
async function withTwo() {
    const { glint, page } = await begun({ theme: RED }, "effects");
    await page.list("effects").tick(0);
    const first = glint.look.theme;
    await page.tab("Mood");
    await page.list("effects").tick(1);
    return { glint, page, first };
}

test("effects go on one after another, and each can be taken off", async () => {
    const { glint, page, first } = await withTwo();
    const both = glint.look.theme;
    assert.ok(!isSame(first, RED) && !isSame(both, first));
    assert.deepEqual(page.fields, { "at-dusk": 100, cooler: 100 });
    assert.deepEqual(page.list("effects").ticked, [1]);
    await page.list("effects").untick(1);
    assert.ok(isSame(glint.look.theme, first));
    await page.press("Undo");
    assert.ok(isSame(glint.look.theme, both));
    await page.press("At dusk");
    assert.deepEqual(page.fields, { cooler: 100 });
    await page.press("Undo");
    await page.press("Take all off");
    assert.ok(isSame(glint.look.theme, RED));
});

test("a slider says how much of an effect there is, down to none", async () => {
    const { glint, page, first } = await withTwo();
    await page.fill("cooler", 40);
    assert.ok(!isSame(glint.look.theme, first));
    await page.fill("cooler", 0);
    assert.ok(isSame(glint.look.theme, first));
    await page.press("Undo");
    assert.deepEqual(page.fields, { "at-dusk": 100, cooler: 100 });
});

test("what is kept is the look that the next effects are put on", async () => {
    const { glint, page } = await withTwo();
    const kept = glint.look.theme;
    await page.press("Keep it like this");
    assert.deepEqual(page.list("effects").ticked, []);
    await page.list("effects").tick(1);
    await page.press("Cooler");
    assert.ok(isSame(glint.look.theme, kept));
});

test("what is changed elsewhere stays when effects change after it", async () => {
    const { glint, page } = await withTwo();
    await glint.wear(withStyle(glint.look.theme, { corners: "round" }));
    assert.deepEqual(page.list("effects").ticked, []);
    await page.list("effects").tick(1);
    await page.press("Cooler");
    assert.equal(styleOf(glint.look.theme).corners, "round");
});
