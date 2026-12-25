// The tab "Garden": a child is put on with a press and is the next parent, each generation can be had again, and what
// is to stay does so.

import assert from "node:assert/strict";
import { test } from "node:test";
import { differs, isSame, plain, withColors, withStyle } from "../making/theme.ts";
import { begun, listOf } from "./begun.ts";

const RED = withStyle(withColors(plain(), false, { accent: "#c81e1e" }), { corners: "round", scene: "dunes" });
const SEA = { ...withStyle(withColors(plain(), false, { window: "#cfe6f0" }), { scene: "sea" }), name: "Sea" };

test("a child that is put on gets children of its own", async () => {
    const { glint, page } = await begun({ theme: RED }, "garden");
    await page.list("children").tick(2);
    const child = glint.look.theme;
    assert.ok(!isSame(child, RED));
    await page.press("Breed this one");
    assert.ok(isSame(glint.look.theme, child));
    assert.deepEqual(page.list("parents").ticked, [1]);
    await page.list("children").tick(2);
    assert.ok(!isSame(glint.look.theme, child));
});

test("a generation before is there with its children", async () => {
    const { glint, page } = await begun({ theme: RED }, "garden");
    await page.list("children").tick(2);
    const child = glint.look.theme;
    await page.press("Breed this one");
    await page.list("children").tick(0);
    await page.list("parents").tick(0);
    assert.ok(isSame(glint.look.theme, RED));
    assert.equal(page.list("parents").tiles.length, 2);
    await page.list("children").tick(2);
    assert.ok(isSame(glint.look.theme, child));
});

test("one part of a child can be taken alone, and what comes of it can have children", async () => {
    const { glint, page } = await begun({ theme: RED }, "garden");
    const children = page.list("children").tiles;
    const has = (part: string) => children.findIndex((_, nth) => page.list("children").menu(nth).includes(part));
    const nth = has("Only its background");
    await page.list("children").choose("Only its background", nth);
    assert.deepEqual(differs(RED, glint.look.theme), ["background"]);
    assert.deepEqual(page.list("children").tiles, children);
    assert.ok(!page.list("children").menu(nth).includes("Only its background"), "it has that now");
    await page.press("Breed this one");
    assert.equal(page.list("parents").tiles.length, 2);
});

test("Undo brings back the children that there were", async () => {
    const { glint, page } = await begun({ theme: RED }, "garden");
    await page.list("children").tick(2);
    const child = glint.look.theme;
    await page.press("Breed this one");
    await page.list("children").tick(0);
    await page.press("Undo");
    await page.press("Undo");
    await page.list("children").tick(2);
    assert.ok(isSame(glint.look.theme, child));
});

test("what stays as it is does so in all children", async () => {
    const { glint, page } = await begun({ theme: RED }, "garden");
    await page.list("locked").tick(0, 1);
    for (const nth of [0, 1, 2, 3, 4, 5]) {
        await page.list("children").tick(nth);
        const parts = differs(RED, glint.look.theme);
        assert.ok(!parts.includes("colors") && !parts.includes("background"));
    }
});

test("a saved theme is the second parent", async () => {
    const { glint, page } = await begun({ theme: RED, saved: [SEA] }, "garden");
    await page.press("A second parent");
    await page.tab("Yours");
    await listOf(page, "second own").tick(0);
    assert.equal(page.openTab, "Garden");
    assert.ok(isSame(glint.look.theme, RED));
    assert.equal(page.list("parents").tiles.length, 2);
    await page.list("parents").tick(1);
    assert.ok(isSame(glint.look.theme, SEA));
});
