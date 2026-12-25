// The palettes that people know: whoever knows one finds its colors, on both sides, and can read all that is there.

import assert from "node:assert/strict";
import { test } from "node:test";
import { faults } from "../making/check.ts";
import { distance } from "../making/color.ts";
import { FAMOUS, famousIn, inFamous } from "../making/famous.ts";
import { wholeOf } from "../making/modes.ts";
import { isSame, paletteOf, plain, styleOf, taken, withStyle } from "../making/theme.ts";
import { begun } from "./begun.ts";

const [NORD, DRACULA] = ["Nord", "Dracula"].map((name) => FAMOUS.find((one) => one.name === name)!);

test("its grounds and its words are the ones that people know, and all of it can be read", () => {
    for (const colors of FAMOUS) {
        const theme = inFamous(plain(), colors);
        for (const isDark of [false, true]) {
            const [had, has] = [isDark ? colors.dark : colors.light, paletteOf(theme, isDark)];
            for (const key of ["window", "sheet", "panel", "text"]) {
                assert.equal(has[key], had[key], `${key} of ${colors.name}`);
            }
            for (const [key, color] of Object.entries(had)) {
                assert.ok(distance(has[key], color) < 0.12, `${key} of ${colors.name}: ${color} is ${has[key]}`);
            }
            assert.deepEqual(faults(wholeOf(has, isDark)), []);
        }
    }
});

test("words name a palette only by its whole name", () => {
    assert.equal(famousIn("a harbor in nord"), NORD);
    assert.equal(famousIn("Rose-Pine, with rain")?.name, "Rosé Pine");
    assert.equal(famousIn("Nordsee"), undefined);
    assert.equal(famousIn(""), undefined);
});

test("a press has the look in the colors that one knows, and nothing else of it changes", async () => {
    const theme = withStyle(plain("Mine"), { corners: "round", scene: "dunes" });
    const { glint, page } = await begun({ theme: { ...theme, mode: "dark" }, isDark: true }, "colors");
    await page.press("Known colors");
    await page.list("famous").tick(FAMOUS.indexOf(DRACULA));
    assert.equal(styleOf(glint.look.theme).dark?.sheet, DRACULA.dark.sheet);
    assert.equal(styleOf(glint.look.theme).light?.sheet, DRACULA.light.sheet);
    assert.ok(isSame(taken(glint.look.theme, plain(), ["colors"]), theme));
    assert.deepEqual(page.list("famous").ticked, [FAMOUS.indexOf(DRACULA)]);
});

test("ideas for words that name one are in its colors", async () => {
    const { glint, page } = await begun();
    await page.fill("A word or a mood", "a rainy night in nord");
    await page.list("ideas").tick(1);
    assert.equal(styleOf(glint.look.theme).light?.sheet, NORD.light.sheet);
});
