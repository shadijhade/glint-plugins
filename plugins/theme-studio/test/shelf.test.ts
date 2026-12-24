// All looks are still there the next time that the studio is opened, and one goes on where one was.

import assert from "node:assert/strict";
import { test } from "node:test";
import { plain, type Theme, withColors, withStyle } from "../making/theme.ts";
import { begun } from "./begun.ts";

const REEF: Theme = { ...withColors(plain(), false, { accent: "#1c7f8a" }), name: "Reef" };
const MOSS: Theme = { ...withStyle(REEF, { corners: "round" }), name: "Moss" };
const PLUM: Theme = { ...withStyle(MOSS, { icons: "line" }), name: "Plum" };

type Glint = Awaited<ReturnType<typeof begun>>["glint"];

/** The names on "All steps" once the studio is opened again. */
async function stepsIn(glint: Glint) {
    const page = await glint.place("Theme Studio");
    await page.press("All steps");
    return { page, names: page.tiles.map(({ title }) => title) };
}

test("who opens the studio again goes on where they were", async () => {
    const { glint, page } = await begun({}, "files");
    await glint.wear(REEF);
    await glint.wear(MOSS);
    await page.close();
    const again = await glint.place("Theme Studio");
    await again.press("Undo");
    assert.equal(glint.look.theme.style?.corners, undefined);
    assert.equal(glint.look.theme.style?.light?.accent, "#1c7f8a");
    await again.close();
    // What was gone back to is where the next time begins.
    const { page: last, names } = await stepsIn(glint);
    assert.deepEqual(names, ["Moss", "Reef", "As it was"]);
    await last.press("Redo");
    assert.equal(glint.look.theme.style?.corners, "round");
});

test("a look that came from elsewhere begins anew, and the others are still there", async () => {
    const { glint, page } = await begun({}, "files");
    await glint.wear(REEF);
    await page.press("All steps");
    await page.press("Keep it");
    await page.close();
    await glint.wear(PLUM);
    const { page: again, names } = await stepsIn(glint);
    // The one that is kept has tiles of its own, before all others.
    assert.deepEqual(names, ["Reef"]);
    await assert.rejects(again.press("Undo"));
    await again.tick(0);
    assert.equal(glint.look.theme.style?.icons, undefined);
    assert.equal(glint.look.theme.style?.light?.accent, "#1c7f8a");
});

test("a look is known again by whatever side is seen, with its name and who made it", async () => {
    const { glint, page } = await begun({}, "files");
    await glint.wear({ ...REEF, author: "Ada" });
    await page.close();
    // Glint has no name for what isn't a theme just as it is, and says which side its own option has.
    await glint.wear({ ...REEF, name: "", mode: "dark" }, true);
    const again = await glint.place("Theme Studio");
    await again.tab("Save and share");
    const fields = again.blocks.flatMap(({ form }) => form ?? []);
    assert.equal(fields.find(({ id }) => id === "Made by")?.hint, "It began as “Reef” by Ada");
    await again.press("Undo");
    assert.equal(glint.look.theme.style?.light?.accent, undefined);
});

test("where there isn't room for all, the oldest aren't there the next time", async () => {
    const { glint, page } = await begun({}, "files");
    const shapes = `<svg xmlns="http://www.w3.org/2000/svg">${'<path d="M0 0h1"/>'.repeat(3_000)}</svg>`;
    const drawings = Object.fromEntries(["a", "b", "c", "d", "e", "f", "g"].map((name) => [name, shapes]));
    // One change of another kind after another, so that each is a step of its own.
    for (let step = 0; step < 30; step += 1) {
        const theme = withColors(plain(), false, { accent: `#1c7f${10 + (step >> 1)}` });
        await glint.wear({ ...withStyle(theme, { drawings }), stripes: (step + 1) % 4 > 1 });
    }
    await page.close();
    const again = await glint.place("Theme Studio");
    const bytes = [...glint.stored.values()].reduce((all: number, one) => all + JSON.stringify(one).length, 0);
    assert.ok(bytes > 7 << 20 && bytes < 9 << 20, `${bytes} bytes`);
    await again.press("Undo");
    assert.equal(glint.look.theme.style?.light?.accent, "#1c7f24");
});
