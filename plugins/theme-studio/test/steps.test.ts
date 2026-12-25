// On "All steps" one goes through all looks that there were, sees any two of them beside each other, and keeps the best.

import assert from "node:assert/strict";
import { test } from "node:test";
import { plain, type Theme, withColors, withStyle } from "../making/theme.ts";
import { begun } from "./begun.ts";

/** Looks of which each differs from the one before it in something else, as one goes on with the same change. */
const REEF: Theme = { ...withColors(plain(), false, { accent: "#1c7f8a" }), name: "Reef" };
const MOSS: Theme = { ...withStyle(REEF, { corners: "round" }), name: "Moss" };
const PLUM: Theme = { ...withStyle(MOSS, { icons: "line" }), name: "Plum" };

/** All steps after these looks were worn, one after another. */
async function stepsOf(...themes: readonly Theme[]) {
    const { glint, page } = await begun({}, "files");
    for (const theme of themes) await glint.wear(theme);
    await page.press("All steps");
    return { glint, page };
}

test("a look is beside the first one until another is taken for that", async () => {
    const { page } = await stepsOf(REEF, MOSS, PLUM);
    assert.ok(page.texts.includes("From “As it was” to “Plum”"));
    await page.tick(2);
    await page.press("Compare others with it");
    await page.tick(1);
    assert.ok(page.texts.includes("From “Reef” to “Moss”"));
});

test("who draws over the row of all looks goes through them", async () => {
    const { glint, page } = await stepsOf(REEF, MOSS, PLUM);
    await page.draw([[0.05, 0.5]]);
    assert.equal(glint.look.theme.style?.light?.accent, undefined);
    await page.draw([
        [0.05, 0.5],
        [0.3, 0.5],
        [0.6, 0.5],
    ]);
    assert.equal(glint.look.theme.style?.corners, "round");
    assert.equal(glint.look.theme.style?.icons, undefined);
});

test("what is kept stands before all others", async () => {
    const { page } = await stepsOf(REEF, MOSS, PLUM);
    await page.tick(2);
    await page.press("Keep it");
    assert.deepEqual(
        page.tiles.map(({ title }) => title),
        ["Reef"],
    );
    await page.press("Kept");
    assert.deepEqual(
        page.tiles.map(({ title }) => title),
        ["Plum", "Moss", "Reef", "As it was"],
    );
});

test("a right click keeps a look, and compares others with it, while another one is on", async () => {
    const { glint, page } = await stepsOf(REEF, MOSS, PLUM);
    assert.ok(!page.list("steps").menu(2).includes("No longer keep it"));
    await page.list("steps").choose("Keep it", 2);
    assert.deepEqual(
        page.list("kept").tiles.map(({ title }) => title),
        ["Reef"],
    );
    await page.list("kept").choose("Compare others with it", 0);
    assert.ok(page.texts.includes("From “Reef” to “Plum”"));
    assert.ok(!page.list("kept").menu(0).includes("Compare others with it"));
    await page.list("kept").choose("Only its shapes", 0);
    assert.equal(glint.look.theme.style?.corners, undefined);
    assert.equal(glint.look.theme.style?.icons, "line");
    await page.list("kept").choose("No longer keep it", 0);
    assert.ok(!page.texts.includes("### Kept"));
});

test("a look says what it was made from where that isn't the one before it", async () => {
    const { glint, page } = await begun({}, "files");
    await glint.wear(REEF);
    await glint.wear(MOSS);
    await page.press("Undo");
    await glint.wear(PLUM);
    await page.press("All steps");
    const [plum, moss, reef] = page.tiles.map(({ detail }) => detail ?? "");
    assert.ok(plum.endsWith("from “Reef”"));
    assert.ok(![moss, reef].some((detail) => detail.includes("from")));
});
