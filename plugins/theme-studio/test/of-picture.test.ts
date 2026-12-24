// Looks from colors: the command on a picture, the dot that is dragged on it, one color alone, and the wallpaper.

import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import plugin from "../main.ts";
import { distance } from "../making/color.ts";
import { isSame, plain, styleOf, type Theme, withStyle } from "../making/theme.ts";
import manifest from "../plugin.json" with { type: "json" };
import { begun } from "./begun.ts";

const COMMAND = "Make a theme of its colors…";
const ROUND = withStyle(plain(), { corners: "round" });

/** The pixels of a picture that is red on its left half and blue on its right one. */
function halves({ width, height }: { width: number; height: number }): Uint8Array {
    const [red, blue] = [
        [200, 40, 30, 255],
        [30, 90, 200, 255],
    ];
    const partAt = (at: number) => (((at >> 2) % width) * 2 < width ? red : blue)[at % 4];
    return Uint8Array.from({ length: width * height * 4 }, (_, at) => partAt(at));
}

/** Glint, and the page of a picture that somebody has chosen the command for. There is a second one beside it. */
async function chosen(pixels: typeof halves) {
    const [boat, hill] = ["C:\\Pictures\\boat-at-sea.png", "C:\\Pictures\\hill.jpg"];
    const files = Object.fromEntries([boat, hill].map((path) => [path, { width: 640, height: 480, pixels }]));
    const glint = await startGlint({ plugin, manifest, files, look: { theme: ROUND, isDark: false } });
    return { glint, hill, page: await glint.run(COMMAND, boat) };
}

/** How far the accent on the side that is seen is from a color. */
const farFrom = (color: string, theme: Theme, isDark: boolean) =>
    distance(color, styleOf(theme)[isDark ? "dark" : "light"]?.accent ?? "#000000");

test("a picture is a theme at once, which can be taken back", async () => {
    const { glint, page } = await chosen(halves);
    assert.equal(page.title, "boat-at-sea.png");
    const { theme } = glint.look;
    assert.equal(theme.name, "Boat at sea");
    assert.ok(styleOf(theme).light && styleOf(theme).dark);
    await page.press("Undo");
    assert.ok(isSame(glint.look.theme, ROUND));
    await page.press("Redo");
    assert.ok(isSame(glint.look.theme, theme));
    await page.press("Back");
    assert.equal(page.openTab, "Begin");
});

test("the window has the color that the dot is dragged to, and all of it is one step", async () => {
    const { glint, page } = await chosen(halves);
    const { theme, isDark } = glint.look;
    await page.move(0, 0.2, 0.5);
    const inRed = glint.look.theme;
    for (const across of [0.4, 0.6, 0.8]) await page.move(0, across, 0.5);
    const inBlue = glint.look.theme;
    const blue = "#1e5ac8";
    assert.ok(farFrom(blue, inBlue, isDark) < farFrom(blue, inRed, isDark));
    await page.press("Undo");
    assert.ok(isSame(glint.look.theme, theme));
    assert.deepEqual(page.list("colors").ticked, [0]);
});

test("another color has the reading that was chosen, and Undo brings back both", async () => {
    const { glint, page } = await chosen(halves);
    const bold = page.list("ways").tiles.findIndex(({ title }) => title === "Bold");
    await page.list("ways").tick(bold);
    const { theme } = glint.look;
    await page.list("colors").tick(2);
    assert.ok(!isSame(glint.look.theme, theme));
    assert.deepEqual(page.list("ways").ticked, [bold]);
    await page.press("Undo");
    assert.ok(isSame(glint.look.theme, theme));
    assert.deepEqual([page.list("colors").ticked, page.list("ways").ticked], [[0], [bold]]);
});

test("a picture that is dropped on the studio takes the place of the one before", async () => {
    const { glint, hill, page } = await chosen(halves);
    await page.drop(hill);
    assert.equal(page.title, "hill.jpg");
    assert.equal(glint.look.theme.name, "Hill");
    await page.press("Back");
    await page.press("Undo");
    assert.equal(glint.look.theme.name, "Boat at sea");
    await page.drop(hill);
    assert.equal(glint.look.theme.name, "Hill");
});

test("a picture that is seen through says so", async () => {
    await assert.rejects(
        chosen(({ width, height }) => new Uint8Array(width * height * 4)),
        /There are no colors in it/,
    );
});

test("one color is a theme once it is chosen, and the wallpaper's are one at once", async () => {
    const { glint, page } = await begun({ theme: ROUND, wallpaper: ["#264653", "#e76f51"] });
    await page.press("One color");
    assert.ok(isSame(glint.look.theme, ROUND));
    await page.fill("color", "#2e7d32");
    assert.ok(farFrom("#2e7d32", glint.look.theme, false) < farFrom("#c81e1e", glint.look.theme, false));
    await page.press("Back");
    const green = glint.look.theme;
    await page.press("The wallpaper");
    assert.ok(!isSame(glint.look.theme, green));
    // It gets a name of its own once it is saved: the wallpaper of tomorrow is another one.
    assert.equal(glint.look.theme.name, "");
});

test("without a wallpaper the page of its colors doesn't open", async () => {
    const { glint, page } = await begun({ theme: ROUND });
    await assert.rejects(page.press("The wallpaper"), /There is no picture behind your windows/);
    assert.equal(page.openTab, "Begin");
    assert.ok(isSame(glint.look.theme, ROUND));
});
