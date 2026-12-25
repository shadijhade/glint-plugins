// A mix has each part from the theme that was asked for, and it can be read however far its colors are on their way.

import assert from "node:assert/strict";
import { test } from "node:test";
import { colorOf, colorsOf, contrast, isDark, lchOf, wayRound } from "../making/color.ts";
import { blended, type Mix } from "../making/mix.ts";
import {
    isSame,
    paletteOf,
    PARTS,
    plain,
    SIGNS,
    styleOf,
    taken,
    type Theme,
    withColors,
    withStyle,
} from "../making/theme.ts";
import { seenOf } from "./seen.ts";

const drawn = (color: string): string =>
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 20'><path fill='${color}' d='M0 9h40v9z'/></svg>`;

const paintOf = (drawing: string): string => /fill='(#[\da-f]{6})'/.exec(drawing)?.[1] ?? "";

/** For both sides, with a boat as its emblem and on its folders. */
const BAY: Theme = {
    ...plain("Bay"),
    font: "Corbel",
    style: {
        light: { window: "#d7e8ef to #f6efe2 at 120", sheet: "#fbfdff", text: "#17293b", accent: "#1f6fa8" },
        dark: { window: "#0d1c2b", sheet: "#12263a", text: "#e6f0f7", accent: "#7cc4ee", quiet: "#9fb4c4" },
        corners: "round",
        emblem: "own:boat",
        folderSign: "own:boat",
        drawings: { boat: drawn("#1f6fa8") },
    },
};

/** For the dark alone, with a boat of its own and something drawn behind the window. */
const EMBER: Theme = {
    ...plain("Ember"),
    mode: "dark",
    headFont: "Georgia",
    style: {
        dark: { window: "#1d1116", sheet: "#26171c", text: "#f7e9e4", accent: "#ff5c7a to #ffb347 at 90" },
        scene: "own",
        corners: "square",
        rows: "ruled",
        emblem: "own:boat",
        drawings: { boat: drawn("#ff5c7a"), scene: drawn("#3a1a22") },
    },
};

/** For the light alone, with light files in a dark window. */
const DEN: Theme = {
    ...plain("Den"),
    mode: "light",
    style: {
        light: { window: "#241a12", sheet: "#f6eddc", text: "#2a1f16", accent: "#2f6b4a", red: "#a83a2a" },
        pattern: "waves",
        sheet: "islands",
    },
};

const LOOKS = [BAY, EMBER, DEN, plain("Plain")];
const PAIRS = LOOKS.flatMap((one) => LOOKS.filter((other) => other !== one).map((other) => [one, other]));

const mixed = (one: Theme, other: Theme, colors: number, parts: Mix["parts"] = {}): Theme =>
    blended(one, other, { colors, parts }, seenOf);

const ALL: Mix["parts"] = Object.fromEntries(PARTS.map((part) => [part, "other"]));

test("at each end of the way there is only one theme", () => {
    for (const [one, other] of PAIRS) {
        assert.ok(isSame(mixed(one, other, 0), one), `${one.name} before ${other.name}`);
        assert.ok(isSame(mixed(one, other, 100, ALL), other), `${other.name} after ${one.name}`);
    }
});

test("a part is from the theme that was asked for", () => {
    for (const part of ["shapes", "files", "text"] as const) {
        assert.ok(isSame(mixed(EMBER, DEN, 0, { [part]: "other" }), taken(EMBER, DEN, [part])), part);
    }
});

function assertRead(theme: Theme, isDarkSide: boolean, what: string): void {
    const [{ sheet, text, quiet }, named] = [seenOf(theme, isDarkSide), paletteOf(theme, isDarkSide)];
    assert.equal(isDark(sheet), isDarkSide, what);
    assert.ok(contrast(text, sheet) >= 7 && contrast(quiet, sheet) >= 4.5, `${text} and ${quiet}, ${what}`);
    const signs = ["accent", ...SIGNS].flatMap((key) => (named[key] ? colorsOf(named[key]) : []));
    for (const color of signs) assert.ok(contrast(color, sheet) >= 3, `${color}, ${what}`);
}

test("on the whole way from one theme to another all can be read", () => {
    for (const [one, other] of PAIRS) {
        for (let colors = 5; colors < 100; colors += 5) {
            const made = mixed(one, other, colors);
            for (const isDarkSide of [false, true]) {
                assertRead(made, isDarkSide, `${one.name} to ${other.name} at ${colors}`);
            }
        }
    }
});

test("the light behind the window is in the color that its theme has for it", () => {
    const one = withColors(withStyle(plain(), { glowFrom: "own" }), false, { glow: "#ffbbcc", accent: "#c81e1e" });
    const other = withColors(withStyle(plain(), { glowFrom: "own", scene: "sea" }), false, { glow: "#8899ff" });
    const made = blended(one, other, { colors: 0, parts: { background: "other" } }, seenOf);
    assert.deepEqual(paletteOf(made, false), { glow: "#8899ff", accent: "#c81e1e" });
    assert.equal(paletteOf(blended(one, other, { colors: 0, parts: {} }, seenOf), false).glow, "#ffbbcc");
});

test("a color goes the shorter way round the wheel", () => {
    const [rose, coral] = [350, 20].map((h) => withColors(plain(), false, { accent: colorOf({ l: 0.5, c: 0.15, h }) }));
    const { c, h } = lchOf(paletteOf(mixed(rose, coral, 50), false).accent);
    assert.ok(Math.abs(wayRound(5, h)) < 4 && c > 0.13, `${c} and ${h}`);
});

test("a sign keeps its drawing, also where the other theme has one by the same name", () => {
    const { emblem, folderSign, drawings } = styleOf(mixed(BAY, EMBER, 0, { bars: "other" }));
    assert.equal(paintOf(drawings[emblem.slice(4)]), "#ff5c7a");
    assert.equal(paintOf(drawings[folderSign.slice(4)]), "#1f6fa8");
});

test("a font that is black by itself gets no heavier from the other theme's head", () => {
    const loud: Theme = { ...DEN, headFont: "Impact", style: { ...DEN.style, headWeight: "thin" } };
    assert.equal(styleOf(mixed(loud, EMBER, 0, { bars: "other" })).headWeight, "thin");
});

test("a scene that was drawn for the dark is light behind a light window", () => {
    const { drawings } = styleOf(mixed({ ...BAY, mode: "light" }, EMBER, 0, { background: "other" }));
    assert.equal(paintOf(drawings.scene), "#3a1a22");
    assert.ok(lchOf(paintOf(drawings["scene-light"])).l > 0.75);
});

test("nothing that is given is changed", () => {
    const before = JSON.stringify(LOOKS);
    for (const [one, other] of PAIRS) mixed(one, other, 50, ALL);
    assert.equal(JSON.stringify(LOOKS), before);
});
