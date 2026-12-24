// What is found in a text that somebody has copied, and what the page for it makes of the look.

import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import plugin from "../main.ts";
import { colorsIn } from "../making/pasted.ts";
import { isSame, plain, withColors, withStyle } from "../making/theme.ts";
import manifest from "../plugin.json" with { type: "json" };
import { begun } from "./begun.ts";

const colorsOf = (text: string) => colorsIn(text).map(({ color }) => color);
const ROUND = withStyle(plain(), { corners: "round" });
const HARBOR = { ...withColors(plain(), true, { accent: "#f2a65a" }), name: "Harbor", mode: "dark" };

test("colors are found in the address of a palette and in lists", () => {
    const palette = ["#264653", "#2a9d8f", "#e9c46a"];
    assert.deepEqual(colorsOf("https://coolors.co/264653-2a9d8f-e9c46a"), palette);
    assert.deepEqual(colorsOf("https://colorhunt.co/palette/2646532A9D8FE9C46A"), palette);
    assert.deepEqual(colorsOf("264653, 2a9d8f\n e9c46a"), palette);
});

test("colors are found as CSS writes them", () => {
    assert.deepEqual(colorsOf("a { color: #FFF; fill: #26465380 } b { color: rgb(233 196 106 / 50%) }"), [
        "#ffffff",
        "#264653",
        "#e9c46a",
    ]);
    assert.deepEqual(colorsOf("hsl(0, 100%, 50%) hsl(0.5turn 100% 50%)"), ["#ff0000", "#00ffff"]);
    assert.deepEqual(colorsOf("oklch(1 0 0) oklch(0% none 40deg)"), ["#ffffff", "#000000"]);
});

test("colors are found in a palette of GIMP", () => {
    const palette = "GIMP Palette\nName: Harbor 2026\nColumns: 3\n# 12 of them\n 38  70  83\tDeep\n233 196 106 Sand\n";
    assert.deepEqual(colorsOf(palette), ["#264653", "#e9c46a"]);
});

test("a color that comes often counts for more, and all shares are one whole", () => {
    const [first, second] = colorsIn("#264653 #e9c46a #e9c46a #e9c46a");
    assert.ok(second.share > first.share);
    assert.ok(Math.abs(first.share + second.share - 1) < 1e-9);
});

test("words, hashes and other numbers are no colors", () => {
    const texts = ["", "Nothing here, not even in 2026", "#12345", "da39a3ee5e6b4b0d3255bfef95601890afd80709"];
    for (const text of texts) assert.deepEqual(colorsOf(text), [], text);
});

test("the window has the colors or the theme that is pasted, and Undo takes it off", async () => {
    const { glint, page } = await begun({ theme: ROUND });
    await page.press("Something copied");
    await page.fill("text", "264653-2a9d8f-e9c46a");
    assert.equal(glint.look.theme.name, "");
    assert.equal(page.list("colors").tiles.length, 4);
    await page.press("Undo");
    assert.ok(isSame(glint.look.theme, ROUND));
    await page.fill("text", JSON.stringify(HARBOR));
    assert.equal(glint.look.theme.name, "Harbor");
    assert.equal(glint.look.isDark, true);
    assert.equal(page.list("found").tiles.length, 2);
    const { theme } = glint.look;
    await page.fill("text", "good morning");
    assert.deepEqual(page.texts, ["There is no theme and no color in it"]);
    assert.ok(isSame(glint.look.theme, theme));
});

test("the file of a theme is picked or dropped, and one without a theme says so", async () => {
    const files = { "C:\\Harbor.json": JSON.stringify(HARBOR), "C:\\notes.json": '{ "notes": [] }' };
    const look = { theme: ROUND, isDark: false };
    const glint = await startGlint({ plugin, manifest, files, look, picks: ["C:\\Harbor.json"] });
    const page = await glint.place("Theme Studio");
    await page.press("Something copied");
    await page.press("Open a file…");
    assert.equal(glint.look.theme.name, "Harbor");
    await page.press("Undo");
    await page.press("Back");
    await assert.rejects(page.drop("C:\\notes.json"), /There is no theme in it/);
    assert.ok(isSame(glint.look.theme, ROUND));
    await page.drop("C:\\Harbor.json");
    assert.equal(page.title, "Harbor.json");
    assert.equal(glint.look.theme.name, "Harbor");
});
