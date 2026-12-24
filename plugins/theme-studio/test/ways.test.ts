// The six ways to have a part of the look: that a press puts one on, that nothing else changes, and that there are others.

import assert from "node:assert/strict";
import { test } from "node:test";
import { isSame, plain, styleOf, withStyle } from "../making/theme.ts";
import { withKeys } from "../pages/ways.ts";
import { begun } from "./begun.ts";

/** The tabs with ways, and what each list of them is called there. */
const PAGES = {
    shapes: { Shapes: "shape-ways", Text: "text-ways", Glass: "glass-ways" },
    files: { "Rows and tiles": "file-ways", Icons: "icon-ways" },
    bars: { Header: "header-ways", Toolbar: "toolbar-ways", Layout: "layout-ways" },
};

for (const [tab, lists] of Object.entries(PAGES)) {
    test(`there are six ways for each part of "${tab}", and a press puts one on`, async () => {
        const { glint, page } = await begun({}, tab);
        for (const [label, list] of Object.entries(lists)) {
            await page.tab(label);
            const before = glint.look.theme;
            assert.equal(page.list(list).tiles.length, 6, label);
            await page.list(list).tick(2);
            assert.ok(!isSame(glint.look.theme, before), label);
            assert.deepEqual(page.list(list).ticked, [2], label);
            await page.press("Undo");
            assert.ok(isSame(glint.look.theme, before), label);
        }
    });
}

test("there are other ways to have, and the first ones come back", async () => {
    const { page } = await begun({}, "files");
    const names = () => page.list("file-ways").tiles.map(({ title }) => title);
    const first = names();
    await page.press("Six others");
    assert.ok(names().every((name) => !first.includes(name)));
    await page.press("Six others");
    assert.deepEqual(names(), first);
});

test("a way leaves the other parts as they are, and nothing of the way before it", async () => {
    const theme = withStyle(plain(), { corners: "round", rows: "ruled", dark: { accent: "#c81e1e" } });
    const { glint, page } = await begun({ theme }, "files");
    for (const at of [0, 1, 2, 3, 4, 5]) {
        await page.list("file-ways").tick(at);
        const { corners, dark, rows, ...rest } = styleOf(glint.look.theme);
        assert.deepEqual([corners, dark], ["round", { accent: "#c81e1e" }]);
        assert.ok(Object.keys(rest).every((key) => ["marks", "tiles", "names"].includes(key)));
    }
});

test("what one side alone has doesn't hide what is put on", () => {
    const theme = withStyle(plain(), { dark: { weather: "snow", accent: "#c81e1e" } });
    const { weather, dark } = styleOf(withKeys(theme, { weather: "rain" }));
    assert.deepEqual([weather, dark], ["rain", { accent: "#c81e1e" }]);
});

test("a part that is pointed at has six ways above its options", async () => {
    const options = ["sidebar-side", "marks", "corners-rows", "density", "tabs", "strokes"];
    const { glint, page } = await begun({ points: [{ label: "Sidebar", options }] }, "files");
    await page.press("Point at a part");
    await page.list("sidebar-ways").tick(1);
    assert.equal(styleOf(glint.look.theme).sidebar, "end");
    assert.deepEqual(page.blocks.find(({ rows }) => rows)?.rows, options);
});

test("where there is nothing behind the glass yet, a light is offered for there", async () => {
    const { glint, page } = await begun({}, "shapes");
    await page.tab("Glass");
    const offer = "Put soft lights behind it";
    const isOffered = () => page.buttons.includes(offer);
    assert.ok(!isOffered(), "there is no glass");
    const at = page.list("glass-ways").tiles.findIndex(({ title }) => title !== "No glass");
    await page.list("glass-ways").tick(at);
    await page.press(offer);
    assert.equal(styleOf(glint.look.theme).scene, "own");
    assert.ok(!isOffered(), "there is a light");
});
