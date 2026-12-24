import assert from "node:assert/strict";
import { test } from "node:test";
import { isSame, plain, styleOf, withColors, withStyle } from "../making/theme.ts";
import { begun } from "./begun.ts";

const RED = withColors(plain(), false, { accent: "#c81e1e" });

test("the studio opens where it was left", async () => {
    const { glint, page } = await begun();
    assert.equal(page.openTab, "Begin");
    await page.tab("Files");
    assert.equal(page.openTab, "Files");
    const again = await glint.place("Theme Studio");
    assert.equal(again.openTab, "Files");
});

test("what is changed with Glint's own options can be taken back, and had again", async () => {
    const { glint, page } = await begun({}, "shapes");
    await glint.wear(withStyle(plain(), { corners: "round" }));
    assert.equal(glint.look.theme.style?.corners, "round");
    await page.press("Undo");
    assert.equal(glint.look.theme.style?.corners, undefined);
    await page.press("Redo");
    assert.equal(glint.look.theme.style?.corners, "round");
});

test("all steps are there, and each can be had again", async () => {
    const { glint, page } = await begun({}, "colors");
    await glint.wear(RED);
    await glint.wear({ ...withStyle(plain(), { corners: "round" }), name: "Harbor" });
    await page.press("All steps");
    assert.deepEqual(
        page.tiles.map(({ title }) => title),
        ["Harbor", "Colors", "As it was"],
    );
    await page.tick(1);
    assert.equal(glint.look.theme.style?.light?.accent, "#c81e1e");
    await page.press("Back");
    assert.equal(page.openTab, "Colors");
});

test("the other side is seen, and stays when something is taken back", async () => {
    const { glint, page } = await begun({}, "colors");
    await page.press("See it in the dark");
    assert.equal(glint.look.isDark, true);
    await glint.wear(RED);
    await page.press("Undo");
    assert.equal(glint.look.isDark, true);
    await page.press("See it in the light");
    assert.equal(glint.look.isDark, false);
});

test("a Glint that goes with Windows still does so after its other side was seen", async () => {
    const { glint, page } = await begun({ theme: { ...RED, mode: "system" } }, "colors");
    await page.press("See it in the dark");
    assert.equal(glint.look.theme.mode, undefined);
    assert.equal(glint.look.isDark, true);
    await page.press("See it in the light");
    assert.equal(glint.look.theme.mode, "system");
});

test("the look before a theme for the dark comes back as it was, with what is behind the window", async () => {
    const { glint, page } = await begun({ theme: { ...RED, backdrop: "mica" } }, "files");
    const round = withStyle(RED, { corners: "round" });
    await glint.wear({ ...round, backdrop: "solid", name: "Harbor", mode: "dark" }, true);
    await page.press("Undo");
    assert.equal(glint.look.isDark, false);
    assert.equal(glint.look.theme.backdrop, "mica");
});

test("what changes nothing is no step", async () => {
    const { page } = await begun({}, "colors");
    await page.press("Swap their colors");
    await assert.rejects(page.press("Undo"));
});

test("a part of the window that is pressed shows its options", async () => {
    const points = [null, { label: "Tabs", options: ["corners-tabs", "tabs"] }];
    const { page } = await begun({ points }, "files");
    await page.press("Point at a part");
    assert.equal(page.openTab, "Files");
    await page.press("Point at a part");
    assert.equal(page.title, "Tabs");
    assert.deepEqual(page.blocks.find(({ rows }) => rows)?.rows, ["corners-tabs", "tabs"]);
});

test("options, effects, drawings and pages are found by a word", async () => {
    const option = (id: string, label: string, sectionLabel: string) => {
        return { id, label, hint: "", section: sectionLabel.toLowerCase(), sectionLabel, of: "shapes" };
    };
    const options = [option("sheet", "What the files lie on", "Surfaces"), option("corners", "Corners", "Corners")];
    const { glint, page } = await begun({ options: options as any }, "files");
    const search = async (text: string) => {
        await page.press("Find anything");
        await page.fill("What it is about", text);
    };
    await search("corner");
    assert.deepEqual(page.blocks.find(({ rows }) => rows)?.rows, ["corners"]);
    await page.fill("What it is about", "nothing like it");
    assert.deepEqual(page.texts, ["Nothing matches that"]);
    await page.press("Back");

    await search("neon");
    await page.list("effects").open(0);
    assert.equal(page.openTab, "Effects");
    assert.ok(!isSame(glint.look.theme, plain()));

    await search("fireflies");
    await page.list("drawings").open(0);
    assert.equal(styleOf(glint.look.theme).scene, "own");
    await page.press("Back");
    assert.equal(page.openTab, "Background");

    await search("stickers");
    await page.press("Stickers");
    assert.equal(page.openTab, "Stickers");
});
