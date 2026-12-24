// What is hard to read in a look is shown for the sides that it is made for, and one press mends it, which can be taken
// back. Where all of it can be read, that is all there is to say.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "glint/test";
import { faults } from "../making/check.ts";
import { plain, type Theme, withColors } from "../making/theme.ts";
import { begun } from "./begun.ts";
import { seenOf } from "./seen.ts";

const GOOD = "Everything is easy to read";

/** Gray words on white, and folders that are nearly white. */
const FOG: Theme = withColors(plain("Fog"), false, { sheet: "#ffffff", text: "#a0a0a0", folder: "#f6f2ea" });

/** The button that says how many things are hard to read. */
const warning = (page: Page): string | undefined => page.buttons.find((label) => label.includes("hard to read"));

const count = (page: Page, kind: string): number => page.blocks.filter((block) => block[kind] !== undefined).length;

test("what is hard to read is mended with one press, and as it was with another", async () => {
    const { glint, page } = await begun({ theme: FOG }, "finish");
    await page.press(warning(page)!);
    assert.equal(page.title, "How well it reads");
    assert.ok(!page.texts.includes(GOOD));
    await page.press("Make it readable");
    assert.deepEqual(faults(seenOf(glint.look.theme, false)), []);
    assert.ok(page.texts.includes(GOOD));
    assert.equal(count(page, "compare"), 1);
    await page.press("Undo");
    assert.equal(glint.look.theme.style?.light?.text, "#a0a0a0");
    assert.ok(page.buttons.includes("Make it readable"));
});

test("only the sides that a theme is made for are looked at", async () => {
    const { page } = await begun({ theme: FOG }, "finish");
    await page.fill("Made for", "dark");
    assert.equal(warning(page), undefined);
    assert.ok(page.texts.includes(GOOD));
    await page.fill("Made for", "light");
    assert.ok(warning(page));
});

test("signs that look alike to other eyes are shown for those eyes alone, and the look stays", async () => {
    const theme = withColors(plain("Moss"), false, { sheet: "#ffffff", red: "#b06a4c", green: "#8a7a4c" });
    const { glint, page } = await begun({ theme }, "finish");
    await page.press("Through other eyes");
    assert.ok(page.texts.includes("What looks alike this way"));
    await page.tab("Without blue");
    assert.ok(page.texts.includes("The icons can still be told apart"));
    await page.tab("Blurred");
    assert.equal(count(page, "compare"), 1);
    assert.deepEqual(glint.look.theme, theme);
});
