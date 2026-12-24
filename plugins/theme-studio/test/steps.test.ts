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
