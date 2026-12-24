// The pad of the tab "Stickers": lines and how they are taken back, and a drawing that is kept until the next time.

import assert from "node:assert/strict";
import { test } from "node:test";
import { BEGINS, emptyPad, isAlike, type Pad, padIn, resized, svgOf } from "../making/pixels.ts";
import { styleOf } from "../making/theme.ts";
import { ACROSS, numberFrom, OWN, placeOf } from "../pages/pad/inks.ts";
import { begun } from "./begun.ts";

type Glint = Awaited<ReturnType<typeof begun>>["glint"];

/** What the pad had on it when it was kept last. */
function kept(glint: Glint): Pad {
    const { svg } = glint.stored.get("pad") as { svg: string };
    return padIn(svg) ?? assert.fail("it is not a drawing of the pad");
}

/** From one corner of the pad to the other. The strip on the right belongs to the scroll bar. */
const DIAGONAL = [
    [0.01, 0.01],
    [0.94, 0.99],
] as const;

test("a line has no gaps, and is taken back as one stroke", async () => {
    const { glint, page } = await begun({}, "stickers");
    await page.press("Begin another one");
    await page.draw(DIAGONAL.slice(0, 1), { ends: false });
    await page.draw(DIAGONAL.slice(1), { begins: false });
    const drawn = kept(glint);
    const across = drawn.cells.filter((_ink, at) => at % (drawn.size + 1) === 0);
    assert.ok(across.every(Boolean), "each cell between the corners has the ink");
    await page.press("Undo a stroke");
    assert.ok(kept(glint).cells.every((ink) => !ink));
    await page.press("Redo a stroke");
    assert.ok(isAlike(kept(glint), drawn));
});

test("a line is there though its beginning did not come", async () => {
    const { glint, page } = await begun({}, "stickers");
    await page.press("Begin another one");
    await page.draw(DIAGONAL, { begins: false });
    assert.ok(kept(glint).cells.some(Boolean));
    await page.press("Undo a stroke");
    assert.ok(kept(glint).cells.every((ink) => !ink));
});

test("each key goes from one color of the paint box to the next", () => {
    const count = 20;
    for (let number = 0; number < count; number += 1) {
        const { across, down, step } = placeOf(number, count);
        const below = numberFrom(number, across, Math.min(1, down + step), count);
        assert.equal(below, number + ACROSS < count ? number + ACROSS : number);
        const above = numberFrom(number, across, Math.max(0, down - step), count);
        assert.equal(above, number >= ACROSS ? number - ACROSS : number);
    }
});

test("a color of one's own is there again the next time", async () => {
    const { glint, page } = await begun({}, "stickers");
    const { across, down } = placeOf(OWN, OWN + 1);
    await page.move(0, across, down);
    await page.fill("Your own color", "#123456");
    await page.close();
    assert.match(JSON.stringify(glint.stored.get("pad")), /#123456/);
});

test("what is on the pad is there again the next time", async () => {
    const { glint, page } = await begun({}, "stickers");
    await page.draw(DIAGONAL);
    const drawn = kept(glint);
    const again = await glint.place("Theme Studio");
    await again.press("Stick it on");
    const [svg] = Object.values<string>(styleOf(glint.look.theme).drawings);
    assert.ok(isAlike(padIn(svg) ?? assert.fail(svg), drawn));
});

test("a drawing can be read again from what a look has of it, and from what Glint makes of that", () => {
    const [{ pad: small }] = BEGINS;
    for (const pad of [small, resized(small, 32), emptyPad(8)]) {
        const svg = svgOf(pad);
        const rewritten = svg
            .replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ')
            .replaceAll(/fill='([^']*)' (.*?)d='([^']*)'/g, 'd="$3" $2 fill="$1"');
        for (const text of [svg, rewritten]) assert.ok(isAlike(padIn(text) ?? assert.fail(text), pad));
    }
    assert.equal(padIn("<svg viewBox='0 0 16 16'><circle r='4'/></svg>"), undefined);
});
