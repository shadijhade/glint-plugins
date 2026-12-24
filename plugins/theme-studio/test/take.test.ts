// Each file is one that its program reads, whatever the theme is called, and what is written in its colors can be read.

import assert from "node:assert/strict";
import { test } from "node:test";
import { dice } from "../making/chance.ts";
import { colorOf, contrast, isColor } from "../making/color.ts";
import { FORMS } from "../making/take.ts";
import { plain, SIGNS, type Theme, withColors } from "../making/theme.ts";
import { seenOf } from "./seen.ts";

const written = (id: string, theme: Theme, isDark: boolean): string => {
    const form = FORMS.find((form) => form.id === id);
    assert.ok(form, id);
    return form.write(theme, seenOf(theme, isDark), isDark);
};

/** A theme with a light or dark ground of any color, and signs of any color at all. */
function anyTheme(seed: number, isDark: boolean): Theme {
    const { between } = dice(seed);
    const ground = (l: number) => colorOf({ l, c: between(0, 0.05), h: between(0, 360) });
    const signs = SIGNS.map((key) => [key, colorOf({ l: between(0, 1), c: between(0, 0.3), h: between(0, 360) })]);
    const l = isDark ? between(0.1, 0.25) : between(0.9, 1);
    const colors = { window: `${ground(l)} to ${ground(l)} at 90`, sheet: ground(l), ...Object.fromEntries(signs) };
    return withColors(plain("Any"), isDark, colors);
}

const names = ["black", "red", "green", "yellow", "blue", "purple", "cyan", "white"];
const large = (name: string) => `bright${name[0].toUpperCase()}${name.slice(1)}`;

test("a terminal has its sixteen colors, and words in the signs' can be read", () => {
    for (let seed = 1; seed <= 60; seed += 1) {
        const scheme = JSON.parse(written("terminal", anyTheme(seed, seed % 2 > 0), seed % 2 > 0));
        for (const name of names.flatMap((name) => [name, large(name)])) assert.ok(isColor(scheme[name]), name);
        for (const name of names.slice(1, -1).flatMap((name) => [name, large(name)])) {
            assert.ok(contrast(scheme[name], scheme.background) >= 4.5, `${name}, seed ${seed}`);
        }
    }
});

test("an editor has code that can be read, and a window of the theme's colors", () => {
    for (let seed = 1; seed <= 60; seed += 1) {
        const isDark = seed % 2 > 0;
        const theme = JSON.parse(written("vscode", anyTheme(seed, isDark), isDark));
        assert.equal(theme.type, isDark ? "dark" : "light");
        for (const [key, color] of Object.entries(theme.colors)) assert.match(String(color), /^#[\da-f]{6,8}$/i, key);
        for (const { settings } of theme.tokenColors) {
            assert.ok(contrast(settings.foreground, theme.colors["editor.background"]) >= 4.5);
        }
    }
});

test("code that is selected can still be read, though an editor leaves it in its colors", () => {
    for (let seed = 1; seed <= 60; seed += 1) {
        const isDark = seed % 2 > 0;
        const any = anyTheme(seed, isDark);
        const loud = withColors(any, isDark, { selection: seenOf(any, isDark).text });
        const { colors, tokenColors } = JSON.parse(written("vscode", loud, isDark));
        const ground = colors["editor.selectionBackground"];
        assert.notEqual(ground, colors["editor.background"]);
        assert.ok(contrast(colors["editor.foreground"], ground) >= 4.5, `seed ${seed}`);
        for (const { settings } of tokenColors) assert.ok(contrast(settings.foreground, ground) >= 2.9, `seed ${seed}`);
    }
});

test("a style sheet has the light and the dark, or the only one there is", () => {
    const both = withColors(withColors(plain("Tide"), false, { window: "#d0e8f0 to #ffffff" }), true, {
        window: "#04141f",
    });
    const css = written("css", both, false);
    assert.match(css, /color-scheme: light dark;/);
    assert.match(css, /--window-from: light-dark\(#d0e8f0, #04141f\);/);
    assert.match(css, /--window-ground: linear-gradient\(180deg, var\(--window-from\), var\(--window-to\)\);/);
    assert.match(css, /--sidebar: var\(--window\);/);

    const night = written("css", { ...withColors(plain("Night"), true, { sheet: "#101418" }), mode: "dark" }, true);
    assert.match(night, /color-scheme: dark;/);
    assert.match(night, /--sheet: #101418;/);
    assert.ok(!night.includes("light-dark"));
});

test("no name breaks a file", () => {
    const theme: Theme = { ...plain('Two "lines" \\\n*/ of # 日本'), author: "Ada: 'one'" };
    const line = 'Two "lines" \\ */ of # 日本';
    for (const id of ["terminal", "vscode"]) assert.equal(JSON.parse(written(id, theme, false)).name, line);
    assert.equal(JSON.parse(written("tokens", theme, false)).color.sheet.$value.hex, "#ffffff");
    assert.ok(
        written("base16", theme, false)
            .split("\n")
            .includes(`name: ${JSON.stringify(line)}`),
    );
    assert.equal(written("gimp", theme, false).split("\n")[1], `Name: ${line}`);
    for (const id of ["css", "obsidian"]) assert.equal(written(id, theme, false).split("*/").length, 2);
    for (const row of written("alacritty", theme, false).split("\n")) {
        assert.match(row, /^$|^#|^\[colors\.\w+\]$|^\w+ = "#[\da-f]{6}"$/);
    }
});

test("base16 has its sixteen colors from the ground to the text", () => {
    const rows = [...written("base16", anyTheme(7, true), true).matchAll(/^ {2}(base0[\dA-F]): "(#[\da-f]{6})"$/gm)];
    assert.equal(rows.length, 16);
    const on = rows.slice(0, 8).map(([, , color]) => contrast(color, rows[0][2]));
    assert.deepEqual(
        on.slice(3),
        on.slice(3).sort((one, other) => one - other),
    );
});
