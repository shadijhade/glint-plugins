// Whatever the five colors and the wish are, the palette is one that can be read, and it is made of them.

import assert from "node:assert/strict";
import { test } from "node:test";
import { dice } from "../making/chance.ts";
import { colorsOf, contrast, distance, isColor, type Lch, lchOf, middle, wayRound } from "../making/color.ts";
import { arranged, HARMONIES } from "../making/harmony.ts";
import { fiveOf, KINDS, paletteFrom, ROLES, USUAL, type Wish, wishOf } from "../making/palette.ts";
import { FILLS, type Palette, PLAIN, plain, SIGNS, withColors } from "../making/theme.ts";
import { seenOf } from "./seen.ts";

const sides = [true, false];
const five = arranged({ l: 0.6, c: 0.12, h: 255 }, HARMONIES[4]);

/** Any five colors, also ones that nobody would choose, and any wish. */
function anything(seed: number, isDark: boolean): { five: Lch[]; wish: Wish } {
    const { next, between, does, one } = dice(seed);
    const color = (): Lch => ({ l: next(), c: does(0.1) ? 0 : between(0, 0.35), h: between(0, 360) });
    const amount = () => (does(0.3) ? one([0, 100]) : between(0, 100));
    return {
        five: does(0.5) ? Array.from({ length: 5 }, color) : arranged(color(), one(HARMONIES)),
        wish: { isDark, tint: amount(), depth: amount(), blend: amount() },
    };
}

/** How well a part is read on another at least, where one or both can be of two colors. */
function read(palette: Palette, part: string, on: string): number {
    const under = palette[on] ?? palette[on === "sidebar" ? "window" : "sheet"];
    return Math.min(...colorsOf(palette[part]).flatMap((one) => colorsOf(under).map((other) => contrast(one, other))));
}

const GROUNDS = ["window", "sidebar", "sheet", "panel", "card"];

/** What has to be read, on what, and how well. */
const LEAST: readonly [parts: readonly string[], on: readonly string[], least: number][] = [
    [["text"], GROUNDS, 6.9],
    [["quiet"], GROUNDS, 4.5],
    [["text"], ["head", "selection"], 4.5],
    [["quiet"], ["selection"], 3],
    [["accent"], ["window", "sheet", "panel"], 3.5],
    [SIGNS, ["sheet", "panel"], 3],
    [["folder"], ["sheet"], 1.5],
    [["line"], ["sheet"], 1.2],
];

test("whatever the colors and the wish are, all of it can be read", () => {
    for (let seed = 1; seed <= 500; seed += 1) {
        for (const isDark of sides) {
            const { five, wish } = anything(seed, isDark);
            const palette = paletteFrom(five, wish);
            for (const [key, fill] of Object.entries(palette)) {
                const most = (FILLS as readonly string[]).includes(key) ? 2 : 1;
                assert.ok(most === 2 || (PLAIN as readonly string[]).includes(key), key);
                assert.ok(colorsOf(fill).every(isColor) && colorsOf(fill).length <= most, `${key}: ${fill}`);
            }
            for (const [parts, grounds, least] of LEAST) {
                for (const part of parts) {
                    for (const on of grounds) {
                        const well = read(palette, part, on);
                        assert.ok(well >= least, `${part} on ${on} has ${well}: seed ${seed}, ${JSON.stringify(wish)}`);
                    }
                }
            }
        }
    }
});

test("the same colors and the same wish give the same palette, and stay as they are", () => {
    const { five, wish } = anything(3, true);
    const copy = structuredClone({ five, wish });
    assert.deepEqual(paletteFrom(five, wish), paletteFrom(five, wish));
    assert.deepEqual({ five, wish }, copy);
});

test("grounds are gray without a tint, and bold with all of it", () => {
    for (const isDark of sides) {
        const gray = paletteFrom(five, { ...USUAL, isDark, tint: 0 });
        const bold = paletteFrom(five, { ...USUAL, isDark, tint: 100 });
        for (const key of ["window", "sheet", "panel", "card", "line"]) assert.ok(lchOf(gray[key]).c < 0.003, key);
        assert.deepEqual([gray.sidebar, gray.head], [undefined, undefined]);
        assert.ok(lchOf(bold.window).c > 0.06);
        assert.ok(distance(bold.sidebar, bold.window) > 0.08 && distance(bold.head, bold.sheet) > 0.15);
    }
});

test("parts stand further from each other with more depth, and grounds have two colors only when wished for", () => {
    for (const isDark of sides) {
        const made = (wish: Partial<Wish>) => paletteFrom(five, { ...USUAL, isDark, ...wish });
        const apart = [0, 50, 100].map((depth) => distance(made({ depth }).window, made({ depth }).sheet));
        assert.ok(apart[0] < 0.01 && apart[1] > apart[0] + 0.03 && apart[2] > apart[1] + 0.03, `${apart}`);
        const { glow: _, ...plain } = made({ blend: 0 });
        assert.ok(Object.values(plain).every((fill) => colorsOf(fill).length === 1));
        assert.equal(colorsOf(made({ blend: 60 }).window).length, 2);
    }
});

test("another accent or other folders leave the grounds as they are", () => {
    for (const isDark of sides) {
        const wish = { ...USUAL, isDark };
        const before = paletteFrom(five, wish);
        const other = { l: 0.7, c: 0.15, h: 340 };
        const [accent, folders] = [1, 2].map((at) => paletteFrom(five.with(at, other), wish));
        for (const key of ["window", "sheet", "panel", "card", "line", "quiet", "glow"]) {
            assert.deepEqual([accent[key], folders[key]], [before[key], before[key]], key);
        }
        assert.deepEqual([accent.folder, folders.accent], [before.folder, before.accent]);
        assert.ok(Math.abs(wayRound(340, lchOf(accent.accent).h)) < 4);
        assert.ok(Math.abs(wayRound(340, lchOf(folders.folder).h)) < 4);
    }
});

test("a sign is still what it is called", () => {
    const own = { red: 25, orange: 55, yellow: 88, green: 150, teal: 188, blue: 254, purple: 300, pink: 354 };
    for (let seed = 1; seed <= 100; seed += 1) {
        for (const isDark of sides) {
            const { five, wish } = anything(seed, isDark);
            const palette = paletteFrom(five, wish);
            for (const sign of SIGNS) {
                const { c, h } = lchOf(palette[sign]);
                assert.ok(Math.abs(wayRound(own[sign], h)) < 13 && c > 0.025, `${sign} is ${palette[sign]}, ${seed}`);
            }
        }
    }
});

test("the wheel begins where the look is", () => {
    const looks: readonly [isDark: boolean, colors: Palette][] = [
        [true, {}],
        [false, {}],
        [true, { window: "#0c1310", sheet: "#121b17", text: "#e6efe6", accent: "#ffab45", folder: "#e8823a" }],
        [true, { window: "#0c3663", sheet: "#0d3b6c", text: "#e3efff", accent: "#ff8371", folder: "#e3efff" }],
        [false, { window: "#f0e7d5", sheet: "#f3ebdb", text: "#23272b", accent: "#b3321f", folder: "#23272b" }],
        [false, { window: "#d9f2e0 to #fff4c9", sheet: "#fafff8", accent: "#336a33", folder: "#c4683f" }],
    ];
    for (const [isDark, colors] of looks) {
        const seen = seenOf(withColors(plain(), isDark, colors), isDark);
        const wish = wishOf(seen, isDark);
        for (const amount of [wish.tint, wish.depth, wish.blend]) assert.ok(amount >= 0 && amount <= 100);
        const again = paletteFrom(fiveOf(seen), wish);
        for (const key of ["window", "sheet", "accent", "folder"]) {
            assert.ok(distance(middle(seen[key]), middle(again[key])) < 0.04, `${key}: ${seen[key]} is ${again[key]}`);
        }
    }
});

test("each kind has a character of its own", () => {
    assert.equal(ROLES.length, five.length);
    for (const isDark of sides) {
        const looks = KINDS.filter(({ wish }) => (wish.isDark ?? isDark) === isDark).map(({ id, wish }) => {
            const whole = { ...USUAL, ...wish, isDark };
            for (const amount of [whole.tint, whole.depth, whole.blend]) assert.ok(amount >= 0 && amount <= 100, id);
            return { id, ...paletteFrom(five, whole) } as Palette;
        });
        looks.forEach((one, at) => {
            for (const other of looks.slice(at + 1)) {
                const window = distance(middle(one.window), middle(other.window));
                assert.ok(window + distance(one.sheet, other.sheet) > 0.025, `${one.id} is as ${other.id}`);
            }
        });
    }
});
