// Everything there is to read can be read once a theme is mended, whatever it was, and the list before sharing is right
// about what a theme lacks.

import assert from "node:assert/strict";
import { test } from "node:test";
import { mended, pairs, ready } from "../making/check.ts";
import { dice } from "../making/chance.ts";
import { colorOf } from "../making/color.ts";
import { underFiles } from "../making/modes.ts";
import { FILLS, paletteOf, plain, SIGNS, type Theme, withColors, withStyle } from "../making/theme.ts";
import { seenOf } from "./seen.ts";

/** A theme of any colors at all, some of its grounds of two, whose files lie on cards or on the sheet. */
function anyTheme(seed: number): Theme {
    const { between, does } = dice(seed);
    const color = () => colorOf({ l: between(0, 1), c: between(0, 0.25), h: between(0, 360) });
    const keys = [...FILLS, "sheet", "panel", "card", "text", "quiet", "folder", ...SIGNS].filter(() => does(0.6));
    const fillOf = (key: string) =>
        (FILLS as readonly string[]).includes(key) && does(0.4) ? `${color()} to ${color()}` : color();
    const any = withColors(plain("Any"), seed % 2 > 0, Object.fromEntries(keys.map((key) => [key, fillOf(key)])));
    return withStyle(any, { rows: does(0.4) ? "cards" : undefined });
}

const failing = (theme: Theme, isDark: boolean) =>
    pairs(seenOf(theme, isDark), underFiles(theme)[0]).filter(({ ratio, least }) => ratio < least);

test("whatever its colors are, a mended theme can be read everywhere", () => {
    for (let seed = 1; seed <= 300; seed += 1) {
        const isDark = seed % 2 > 0;
        const theme = mended(anyTheme(seed), isDark, seenOf(anyTheme(seed), isDark));
        assert.deepEqual(failing(theme, isDark), [], `seed ${seed}`);
    }
});

test("only what can't be read is changed", () => {
    const theme = withColors(plain("Pale"), false, {
        sheet: "#ffffff",
        text: "#222222",
        quiet: "#c0c0c0",
        red: "#ffaaaa",
    });
    const { quiet, red, ...others } = paletteOf(mended(theme, false, seenOf(theme, false)), false);
    assert.notEqual(quiet, "#c0c0c0");
    assert.notEqual(red, "#ffaaaa");
    assert.equal(others.sheet, "#ffffff");
    assert.equal(others.text, "#222222");
    assert.equal(others.window, undefined);
});

test("a theme that can be read is given back as it is", () => {
    const theme = withColors(plain("Fine"), true, { window: "#101418", text: "#f0f0f0", title: "#ffffff to #dddddd" });
    assert.deepEqual(failing(theme, true), []);
    assert.equal(mended(theme, true, seenOf(theme, true)), theme);
});

test("light names on a dark sidebar beside light files are read", () => {
    const seen = seenOf(withColors(plain("Den"), false, { window: "#201810", sheet: "#f4ead8" }), false);
    const sidebar = pairs(seen).find(({ id }) => id === "sidebar");
    assert.equal(sidebar?.text, "sheet");
    assert.ok(sidebar.ratio > 10);
});

const undone = (theme: Theme) =>
    ready(theme, { light: seenOf(theme, false), dark: seenOf(theme, true) }).flatMap(({ id, isDone }) =>
        isDone ? [] : [id],
    );

test("the list says what a theme lacks before others get it", () => {
    assert.deepEqual(undone(plain()), ["name", "look", "author", "about", "tags"]);
    // As Glint says how it looks when nobody has changed that.
    assert.ok(undone({ ...plain(), mode: "system", backdrop: "mica" }).includes("look"));
    const colors = { window: "#101820", accent: "#ffb45a", folder: "#e89a3c" };
    const lamp = { ...withColors(plain("Lamp"), true, colors), author: "Ada", about: "A warm light.", tags: ["dark"] };
    assert.deepEqual(undone(lamp), ["sides"]);
    assert.deepEqual(undone({ ...lamp, mode: "dark" }), []);
    assert.deepEqual(undone({ ...lamp, mode: "dark", about: "More at example.com" }), ["words"]);
});

test("the gallery takes no unknown option and no drawing that is more than shapes", () => {
    const lamp = {
        ...withColors(plain("Lamp"), true, { window: "#101820" }),
        author: "Ada",
        about: "A lamp",
        tags: ["dark"],
    };
    const theme: Theme = { ...lamp, mode: "dark" };
    const drawn = (inside: string) =>
        withStyle(theme, { drawings: { moon: `<svg viewBox='0 0 9 9'>${inside}</svg>` } });
    assert.deepEqual(undone(drawn("<circle cx='4' cy='4' r='3' fill='@accent'/>")), []);
    assert.deepEqual(undone(drawn("<text>Moon</text>")), ["shapes"]);
    assert.deepEqual(undone(drawn("<use href='https://example.com/a.svg'/>")), ["shapes"]);
    assert.deepEqual(undone(withStyle(theme, { corners: "roundish" })), ["known"]);
});

test("the icons of files that lie on cards are to be seen there, and not on the sheet", () => {
    const loud = withColors(plain("Loud"), false, { sheet: "#ffe100", card: "#ffffff", yellow: "#d9a400" });
    const names = (theme: Theme) => failing(theme, false).map(({ id, on }) => `${id} on ${on}`);
    assert.deepEqual(names(loud), ["signs on sheet", "folder on sheet"]);
    const onCards = withStyle(loud, { rows: "cards" });
    assert.deepEqual(names(onCards), []);
    assert.equal(mended(onCards, false, seenOf(onCards, false)), onCards);
});
