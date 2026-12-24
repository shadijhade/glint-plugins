// A look becomes a theme with all that is said of it, for the side that it is good on, and others get just that.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "glint/test";
import { plain, type Theme, withColors } from "../making/theme.ts";
import { begun } from "./begun.ts";

const SEA: Theme = withColors(plain(), false, { accent: "#1f5f8a", window: "#e4eef4" });
const SAND: Theme = withColors(plain(), false, { accent: "#8a5a1f", window: "#f4ece0" });

/** What stands below a field. */
const hintOf = (page: Page, field: string): string | undefined =>
    page.blocks.flatMap(({ form }) => form ?? []).find(({ id }) => id === field)?.hint;

const isOff = (page: Page, button: string): boolean =>
    page.blocks.flatMap(({ buttons }) => buttons ?? []).find(({ label }) => label === button)?.off ?? false;

test("a look is saved with what is said of it, and over the theme of its name after that", async () => {
    const { glint, page } = await begun({ theme: SEA }, "finish");
    await page.fill("Name", "Low Tide");
    await page.fill("Made by", "Ada");
    await page.fill("About it", "Cold water, early");
    await page.press("calm");
    assert.equal(hintOf(page, "Name"), "It becomes a new theme of yours");
    await page.press("Save");
    const [{ name, author, about, tags, style }, ...others] = glint.look.saved;
    assert.deepEqual(
        { name, author, about, tags },
        { name: "Low Tide", author: "Ada", about: "Cold water, early", tags: ["calm"] },
    );
    assert.equal(style?.light?.accent, "#1f5f8a");
    assert.deepEqual(others, []);
    assert.ok(page.buttons.includes("Saved"));

    await glint.wear(SAND);
    assert.equal(hintOf(page, "Name"), "It replaces your “Low Tide”");
    await page.press("Save");
    assert.deepEqual(
        glint.look.saved.map(({ name, style }) => [name, style?.light?.accent]),
        [["Low Tide", "#8a5a1f"]],
    );
    await page.fill("Name", "High Tide");
    await page.press("Save");
    assert.equal(glint.look.saved.length, 2);
});

test("the next look that is saved leaves the one before it as it is", async () => {
    const { glint, page } = await begun({}, "start");
    for (const color of ["#2e7d32", "#c62828"]) {
        await page.press("One color");
        await page.fill("color", color);
        await page.press("Back");
        await page.press("Save…");
        assert.equal(hintOf(page, "Name"), "It becomes a new theme of yours");
        await page.press("Save");
        await page.tab("Begin");
    }
    const [green, red] = glint.look.saved;
    assert.notEqual(green.name, red.name);
    assert.notEqual(green.style?.light?.accent, red.style?.light?.accent);
});

test("a look that has the name of another theme can stay beside it", async () => {
    const saved = ["Low Tide", "Low Tide 2"].map((name) => ({ ...SAND, name }));
    const { glint, page } = await begun({ theme: { ...SEA, name: "Low Tide" }, saved }, "finish");
    await page.press("Keep both");
    assert.deepEqual(
        glint.look.saved.map(({ name, style }) => [name, style?.light?.accent]),
        [
            ["Low Tide", "#8a5a1f"],
            ["Low Tide 2", "#8a5a1f"],
            ["Low Tide 3", "#1f5f8a"],
        ],
    );
    assert.equal(page.fields.Name, "Low Tide 3");
    assert.ok(page.buttons.includes("Saved") && !page.buttons.includes("Keep both"));
});

test("a number that belongs to the name stays in it", async () => {
    const saved = [{ ...SAND, name: "Route 66" }];
    const { glint, page } = await begun({ theme: { ...SEA, name: "Route 66" }, saved }, "finish");
    await page.press("Keep both");
    assert.deepEqual(
        glint.look.saved.map(({ name }) => name),
        ["Route 66", "Route 66 2"],
    );
});

test("a saved look stays the same theme while its effect is changed", async () => {
    const { glint, page } = await begun({ theme: SEA }, "effects");
    await page.list("effects").tick(0);
    await page.tab("Save and share");
    await page.fill("Name", "Neon Night");
    await page.press("Save");
    await page.tab("Effects");
    await page.fill("at-dusk", 60);
    await page.tab("Save and share");
    assert.equal(page.fields.Name, "Neon Night");
    await page.press("Save");
    assert.deepEqual(
        glint.look.saved.map(({ name }) => name),
        ["Neon Night"],
    );
});

test("a name that the gallery has already isn't offered to everyone", async () => {
    const { page } = await begun({ theme: SEA, shared: [{ ...SAND, name: "Orbit" }] }, "finish");
    await page.fill("Name", "orbit");
    await assert.rejects(page.press("Offer it to everyone"));
    await page.fill("Name", "Orbiter");
    await page.press("Offer it to everyone");
});

test("the theme of somebody else gets another name, and the person's own", async () => {
    const { glint, page } = await begun({ theme: { ...SEA, name: "Harbor", author: "Grace" } }, "finish");
    assert.notEqual(page.fields.Name, "Harbor");
    assert.equal(page.fields["Made by"], "");
    assert.equal(hintOf(page, "Made by"), "It began as “Harbor” by Grace");
    await page.fill("Made by", "Ada");
    const next = await glint.place("Theme Studio");
    assert.equal(next.fields["Made by"], "Ada");
});

test("another name is thought up with each press", async () => {
    const { page } = await begun({ theme: SEA }, "finish");
    const names = [page.fields.Name];
    for (let press = 0; press < 3; press += 1) {
        await page.press("Think of another name");
        names.push(page.fields.Name);
    }
    assert.equal(new Set(names).size, 4);
});

test("a look that is good in the dark alone is made for the dark, unless the person says otherwise", async () => {
    const theme = withColors(plain(), true, { window: "#10202c", accent: "#7cc4ee" });
    const { glint, page } = await begun({ theme, isDark: true }, "finish");
    assert.equal(page.fields["Made for"], "dark");
    await page.press("Save");
    assert.equal(glint.look.saved[0].mode, "dark");
    await page.fill("Made for", "both");
    await page.press("Save");
    assert.equal(glint.look.saved[0].mode, undefined);
});

test("a theme has five tags at the most, and the first to press go with it", async () => {
    const { page } = await begun({ theme: SEA }, "finish");
    assert.ok(page.buttons.includes("light"));
    assert.ok(!page.buttons.includes("dark"));
    await page.press("More tags");
    for (const tag of ["light", "cold", "calm", "paper", "space"]) await page.press(tag);
    assert.ok(isOff(page, "retro"));
    await page.press("paper");
    assert.ok(!isOff(page, "retro"));
});

test("others get the theme as it stands there, once it is one", async () => {
    const nothing = await begun({}, "finish");
    assert.ok(isOff(nothing.page, "Offer it to everyone"));
    const { glint, page } = await begun({ theme: SEA }, "finish");
    await page.fill("Name", "Low Tide");
    await page.fill("About it", "Cold water");
    await page.press("Offer it to everyone");
    await page.press("Save its file");
    await page.press("Copy its text");
    const all = [glint.look.offered[0], glint.look.exported[0], JSON.parse(glint.copied[0])];
    for (const { name, about, style } of all) {
        assert.deepEqual([name, about, style.light.accent], ["Low Tide", "Cold water", "#1f5f8a"]);
    }
});
