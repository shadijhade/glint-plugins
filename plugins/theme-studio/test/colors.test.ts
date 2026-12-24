// The tab "Colors": what a drag on the wheel and a press make of the look, that all of it can be taken back, and that a look
// that wasn't made here stays what it is.

import assert from "node:assert/strict";
import { test } from "node:test";
import { isDark, middle } from "../making/color.ts";
import { isSame, paletteOf, plain, styleOf, type Theme, withColors, withStyle } from "../making/theme.ts";
import { begun } from "./begun.ts";

/** A black bar over a dark window, a pattern in the color of the folders, two signs of its own, and a light side. */
const HARBOR: Theme = {
    ...plain("Harbor"),
    style: {
        corners: "round",
        pattern: "waves",
        light: { window: "#dbe7f1", accent: "#0b6aa8" },
        dark: {
            window: "#0d1822 to #2a1c2e at 120",
            title: "#000000",
            sheet: "#1b2430",
            text: "#e4edf5",
            accent: "#6cc1f5",
            folder: "#f0c25a",
            patternColor: "#f0c25a",
            red: "#ff6b6b",
            green: "#5ad68a",
        },
    },
};

/** The numbers of two handles, and two places on the wheel. */
const [ACCENT, FOLDERS] = [1, 2];
const LEFT = [0.15, 0.5] as const;
const TOP = [0.5, 0.15] as const;

const opened = (theme = HARBOR, isDark = true) => begun({ theme, isDark }, "colors");

type Page = Awaited<ReturnType<typeof begun>>["page"];

/** Where the handles are, in hundredths of the wheel. */
const placesOn = (page: Page): number[][] => {
    const { picture } = page.blocks.find(({ picture }) => picture?.handles);
    return picture.handles.map(({ across, down }: any) => [across, down].map((far) => Math.round(far * 100)));
};

/** The small windows of the kinds. */
const kindsOn = (page: Page) => page.blocks.find(({ id }) => id === "kinds");

/** The names of the colors on the dark side that differ. */
function changedIn(one: Theme, other: Theme): string[] {
    const [before, after] = [paletteOf(one, true), paletteOf(other, true)];
    const names = Object.keys({ ...before, ...after });
    return names.filter((name) => before[name] !== after[name]).sort();
}

test("a drag changes what goes along with the handle, and nothing else", async () => {
    const { glint, page } = await opened();
    assert.ok(isSame(glint.look.theme, HARBOR));
    await page.move(FOLDERS, ...LEFT);
    assert.deepEqual(changedIn(HARBOR, glint.look.theme), ["folder", "patternColor"]);
    assert.deepEqual(paletteOf(glint.look.theme, false), paletteOf(HARBOR, false));
    assert.deepEqual([styleOf(glint.look.theme).corners, glint.look.theme.name], ["round", "Harbor"]);
    assert.ok("light" in page.fields && page.blocks.some(({ form }) => form?.[1]?.label === "Light of the folders"));
});

test("a drag is one step, and the handles go back with the look", async () => {
    const { glint, page } = await opened();
    const [first, small] = [placesOn(page), kindsOn(page)];
    for (const [across, down] of [LEFT, TOP, LEFT]) await page.move(ACCENT, across, down);
    const [after, moved] = [placesOn(page), glint.look.theme];
    assert.deepEqual(after[ACCENT], [15, 50]);
    assert.deepEqual(kindsOn(page), small, "small windows are made anew while the hand moves");
    await new Promise((done) => setTimeout(done, 500));
    assert.notDeepEqual(kindsOn(page), small);
    await page.press("Undo");
    assert.ok(isSame(glint.look.theme, HARBOR));
    assert.deepEqual(placesOn(page), first);
    await page.press("Redo");
    assert.ok(isSame(glint.look.theme, moved));
    assert.deepEqual(placesOn(page), after);
});

test("by a rule all go with the handle that is dragged, also after another option has changed", async () => {
    const { glint, page } = await opened();
    await page.fill("Harmony", "opposite");
    await glint.wear(withStyle(glint.look.theme, { corners: "square" }));
    assert.equal(page.fields.Harmony, "opposite");
    const before = placesOn(page);
    await page.move(ACCENT, ...TOP);
    placesOn(page).forEach((place, at) => assert.notDeepEqual(place, before[at], `handle ${at}`));
    assert.equal(styleOf(glint.look.theme).corners, "square");
});

test("a kind makes all of the window, and turns it to the side that it is for", async () => {
    const { glint, page } = await opened(plain(), false);
    const night = page.tiles.findIndex(({ title }) => title === "Night");
    await page.list("kinds").tick(night);
    assert.deepEqual([glint.look.isDark, page.list("kinds").ticked], [true, [night]]);
    assert.ok(isDark(middle(paletteOf(glint.look.theme, true).window)));
    await page.press("Undo");
    assert.deepEqual([glint.look.isDark, isSame(glint.look.theme, plain())], [false, true]);
});

test("a look keeps its own drawings, though the small windows of the kinds are without them", async () => {
    const drawings = { scene: '<svg viewBox="0 0 8 8"><path d="M0 0h8v8z"/></svg>' };
    const { glint, page } = await opened(withStyle(HARBOR, { drawings }));
    assert.ok(!JSON.stringify(kindsOn(page)).includes("<svg"), "a drag has all of them sent to Glint at each step");
    await page.list("kinds").tick(0);
    assert.deepEqual(styleOf(glint.look.theme).drawings, drawings);
});

test("the die throws colors that a plain window shows", async () => {
    const { glint, page } = await opened(plain(), false);
    await page.press("Other colors");
    const thrown = glint.look.theme;
    assert.ok(paletteOf(thrown, false).window && page.fields.tint >= 40);
    await page.press("Other colors");
    assert.ok(!isSame(glint.look.theme, thrown));
    await page.press("Undo");
    assert.ok(isSame(glint.look.theme, thrown));
});

test("what is hard to read is said, and mended on a press", async () => {
    const { glint, page } = await opened(withColors(HARBOR, true, { text: "#2a3440" }));
    assert.ok(page.buttons.includes("Make it readable"));
    await page.press("Make it readable");
    assert.ok(!page.buttons.includes("Make it readable") && page.texts.includes("Everything is easy to read"));
    assert.equal(paletteOf(glint.look.theme, true).title, "#000000");
});

test("the other side is made from the one that is seen, and the two can have each other's colors", async () => {
    const { glint, page } = await opened();
    await page.press("Make the light side from this");
    const made = glint.look.theme;
    assert.deepEqual([glint.look.isDark, paletteOf(made, true)], [false, paletteOf(HARBOR, true)]);
    assert.notDeepEqual(paletteOf(made, false), paletteOf(HARBOR, false));
    await page.press("Undo");
    await page.press("Swap their colors");
    const [light, dark] = [false, true].map((isDark) => paletteOf(glint.look.theme, isDark));
    assert.deepEqual(
        [light, dark].map(({ window }) => isDark(middle(window))),
        [false, true],
    );
    assert.ok(changedIn(HARBOR, glint.look.theme).includes("accent"));
});
