// Mixing: what the slider and the ticks make of two looks, how it is taken back, and that nothing is lost that was
// changed elsewhere meanwhile.

import assert from "node:assert/strict";
import { test } from "node:test";
import { differs, isSame, plain, styleOf, withColors, withStyle } from "../making/theme.ts";
import { begun, listOf } from "./begun.ts";

const RED = withStyle(withColors(plain(), false, { accent: "#c81e1e" }), { corners: "round", scene: "dunes" });
const SEA = { ...withStyle(withColors(plain(), false, { window: "#cfe6f0" }), { scene: "sea" }), name: "Sea" };
const WOOD = { ...withStyle(withColors(plain(), false, { window: "#d8e8c8" }), { scene: "forest" }), name: "Wood" };

/** The page with "Sea" as the second look. */
async function withSea() {
    const { glint, page } = await begun({ theme: RED, saved: [SEA, WOOD] }, "garden");
    await page.press("Mix with another look");
    await page.tab("Yours");
    await listOf(page, "second own").tick(0);
    return { glint, page };
}

test("the colors go from the one look to the other", async () => {
    const { glint, page } = await withSea();
    assert.deepEqual(differs(RED, glint.look.theme), ["colors"]);
    await page.fill("Colors", 100);
    assert.ok(!differs(SEA, glint.look.theme).includes("colors"));
    assert.equal(styleOf(glint.look.theme).scene, "dunes");
    await page.fill("Colors", 0);
    assert.ok(isSame(glint.look.theme, RED));
});

test("each other part comes from the one look or the other", async () => {
    const { glint, page } = await withSea();
    await page.fill("Colors", 0);
    const at = page.list("parts").tiles.findIndex(({ title }) => title === "Background");
    await page.list("parts").tick(at);
    assert.deepEqual(differs(RED, glint.look.theme), ["background"]);
    assert.equal(styleOf(glint.look.theme).scene, "sea");
    await page.press("Undo");
    assert.deepEqual(page.list("parts").ticked, []);
    assert.equal(styleOf(glint.look.theme).scene, "dunes");
});

test("each of the two looks can be had as a whole", async () => {
    const { glint, page } = await withSea();
    await page.list("both").tick(1);
    assert.ok(isSame(glint.look.theme, SEA));
    await page.list("both").tick(0);
    assert.ok(isSame(glint.look.theme, RED));
});

test("another second look is mixed into the same first one", async () => {
    const { glint, page } = await withSea();
    await page.press("Mix with another look");
    await listOf(page, "second own").tick(1);
    assert.deepEqual(
        page.list("both").tiles.map(({ title }) => title),
        ["This one", "Wood"],
    );
    await page.fill("Colors", 0);
    assert.ok(isSame(glint.look.theme, RED));
});

test("what is changed elsewhere is a part of the first look from then on", async () => {
    const { glint, page } = await withSea();
    await glint.wear(withStyle(glint.look.theme, { corners: "square" }));
    await page.fill("Colors", 30);
    assert.equal(styleOf(glint.look.theme).corners, "square");
});
