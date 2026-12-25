// The tab "Stickers": what a drawing is for in the look, and that the two belong together.

import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import plugin from "../main.ts";
import { isSame, plain, styleOf, withStyle } from "../making/theme.ts";
import { WAYS } from "../pages/pad/arranged.ts";
import manifest from "../plugin.json" with { type: "json" };
import { begun } from "./begun.ts";

type Begun = Awaited<ReturnType<typeof begun>>;

const LINE = [
    [0.01, 0.01],
    [0.94, 0.99],
] as const;

/** What the look has under the name that the first sticker shows. */
function stuckOn({ look: { theme } }: Begun["glint"]): string {
    const { stickers, drawings } = styleOf(theme);
    return drawings[stickers[0].draw.replace("own:", "")];
}

test("a drawing that is stuck on follows the pad until another one is begun", async () => {
    const { glint, page } = await begun({}, "stickers");
    await page.press("Stick it on");
    const before = stuckOn(glint);
    const pictures = page.pictures;
    await page.draw(LINE);
    const drawn = stuckOn(glint);
    assert.notEqual(drawn, before);
    await page.press("Undo");
    assert.equal(stuckOn(glint), before);
    assert.deepEqual(page.pictures, pictures, "the pad has gone back with the look");
    await page.press("Redo");
    await page.press("Another creature");
    await page.draw(LINE);
    assert.equal(stuckOn(glint), drawn);
    await page.list("drawn").tick(0);
    await page.draw(LINE.map(([across, down]) => [across, 1 - down] as const));
    assert.notEqual(stuckOn(glint), drawn, "it is on the pad again");
});

test("it follows in the form that Glint gives it too, and an option that was changed there stays", async () => {
    const { glint, page } = await begun({}, "stickers");
    await page.press("Stick it on");
    const { theme } = glint.look;
    const { drawings, ...style } = styleOf(theme);
    const rewritten = Object.entries<string>(drawings).map(([name, svg]) => [name, svg.replaceAll("'", '"')]);
    await glint.wear({ ...theme, style: { ...style, drawings: Object.fromEntries(rewritten), pattern: "waves" } });
    const before = stuckOn(glint);
    await page.draw(LINE);
    assert.notEqual(stuckOn(glint), before);
    assert.equal(styleOf(glint.look.theme).pattern, "waves");
});

test("each use puts the drawing there, and takes it away again", async () => {
    const { glint, page } = await begun({}, "stickers");
    const seen = () => styleOf(glint.look.theme);
    const before = seen();
    for (const [use, option] of [
        ["On all folders", "folderSign"],
        ["In the title bar", "emblem"],
        ["As a pattern", "pattern"],
    ]) {
        await page.press(use);
        assert.ok(seen()[option], use);
        await page.press(use);
        assert.deepEqual(seen(), before, use);
    }
    await page.fill("As the icon of", "file-image");
    const icon = seen().drawings["file-image"];
    await page.draw(LINE);
    assert.notEqual(seen().drawings["file-image"], icon, "it follows the pad as well");
    await page.fill("As the icon of", "");
    assert.deepEqual(seen(), before);
});

test("several are put on with one press, and taken away with the next", async () => {
    const theme = withStyle(plain(), { stickers: [{ draw: "heart", on: "head" }] });
    const { glint, page } = await begun({ theme }, "stickers");
    const stickers = () => styleOf(glint.look.theme).stickers;
    for (const signs of ["Pictures that go together", "Your drawing"]) {
        await page.tab(signs);
        for (const way of [0, 1, 2]) {
            await page.list("ways").tick(way);
            assert.ok(stickers().length > 3, "beside the one in the head, which stays");
            assert.deepEqual(page.list("ways").ticked, [way]);
        }
        await page.list("ways").untick(2);
        assert.equal(stickers().length, 1);
    }
});

test("nothing is written over the one in the sidebar", async () => {
    const { glint, page } = await begun({ theme: plain() }, "stickers");
    await page.list("ways").tick(WAYS.findIndex(({ on }) => on === "sidebar"));
    const [{ on, at, keepsClear }] = styleOf(glint.look.theme).stickers;
    assert.deepEqual([on, at, keepsClear], ["sidebar", "bottom", true]);
});

test("a small head becomes a usual one for the stickers in it", async () => {
    const { glint, page } = await begun({ theme: withStyle(plain(), { head: "small" }) }, "stickers");
    const way = WAYS.findIndex(({ on }) => on === "head");
    await page.list("ways").tick(way);
    const { head, stickers } = styleOf(glint.look.theme);
    assert.equal(head, undefined);
    assert.ok(stickers.length > 0);
});

test("the person hears of it when no more stickers or drawings have room", async () => {
    const sticker = { draw: "heart", on: "panel" };
    const many = withStyle(plain(), { stickers: Array.from({ length: 22 }, () => sticker) });
    const full = await begun({ theme: many }, "stickers");
    await full.page.list("ways").tick(WAYS.findIndex(({ on }) => on === "files"));
    assert.equal(styleOf(full.glint.look.theme).stickers.length, 24);
    assert.deepEqual(full.page.notices, ["There is room for 24 stickers"]);
    const drawings = Object.fromEntries(Array.from({ length: 64 }, (_, at) => [`drawing-${at}`, "<svg/>"]));
    const theme = withStyle(plain(), { drawings });
    const { glint, page } = await begun({ theme }, "stickers");
    await page.press("Stick it on");
    assert.ok(isSame(glint.look.theme, theme));
    assert.deepEqual(page.notices, ["There is no room for more drawings"]);
});

test("a picture is on the pad in cells, and a drawing is stuck on as it is", async () => {
    const [cat, fox] = ["C:\\Pictures\\cat.png", "C:\\Pictures\\Fox.svg"];
    const pixels = { width: 64, height: 32, pixels: new Uint8Array(64 * 32 * 4).fill(255) };
    const svg = `<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="#d9480f"/></svg>`;
    const stored = { tab: "stickers" };
    const look = { theme: plain(), isDark: false };
    const glint = await startGlint({ plugin, manifest, stored, look, files: { [cat]: pixels, [fox]: svg } });
    const page = await glint.place("Theme Studio");
    await page.drop(cat);
    await page.press("Stick it on");
    assert.match(stuckOn(glint), /#ffffff/);
    await page.drop(fox);
    const { stickers, drawings } = styleOf(glint.look.theme);
    assert.equal(stickers.length, 2);
    assert.match(drawings[stickers[1].draw.replace("own:", "")], /circle/);
});
