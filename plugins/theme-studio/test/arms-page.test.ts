// The page of the coats of arms: a name has its windows as soon as it is typed, a press puts one on, and "Undo" takes
// it back.

import assert from "node:assert/strict";
import { test } from "node:test";
import { plugin } from "glint";
import { startGlint } from "glint/test";
import { armsOf, themeOf } from "../making/arms.ts";
import { isSame, plain } from "../making/theme.ts";
import { arms } from "../pages/arms.ts";
import { studio } from "../pages/studio.ts";
import manifest from "../plugin.json" with { type: "json" };

/** The studio, opened at this page. */
async function opened() {
    const glint = await startGlint({
        plugin: plugin({
            places: {
                studio: (given) =>
                    studio(given, "start", async (about) => ({ title: "A coat of arms", side: arms(about) })),
            },
        }),
        manifest,
        look: { theme: plain(), isDark: false },
    });
    const page = await glint.place("Theme Studio");
    return { glint, page, titles: () => page.list("houses").tiles.map(({ title }) => title) };
}

test("a name has its windows as soon as it is typed, a press puts one on, and Undo takes it back", async () => {
    const { glint, page } = await opened();
    await page.fill("A name", " Zoë ");
    assert.ok(isSame(glint.look.theme, plain()));
    await page.list("houses").tick(2);
    assert.ok(isSame(glint.look.theme, themeOf(armsOf("zoe", 2))));
    assert.equal(glint.look.theme.name, "House of Zoë");
    assert.deepEqual(page.list("houses").ticked, [2]);
    await page.press("Undo");
    assert.ok(isSame(glint.look.theme, plain()));
});

test("there are six at once before a name is typed, and always six others", async () => {
    const { page, titles } = await opened();
    assert.equal(titles().length, 6);
    await page.fill("A name", "Zoë");
    const first = titles();
    await page.press("Six others");
    assert.equal(new Set([...first, ...titles()]).size, 12);
    await page.fill("A name", "zoe");
    assert.deepEqual(titles(), first);
});
