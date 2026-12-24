// The other side of a theme can be read, is truly light or dark and of the same family. The good side stays as it was.

import assert from "node:assert/strict";
import { test } from "node:test";
import { dice } from "../making/chance.ts";
import { colorOf, colorsOf, contrast, isDark, lchOf, readable, wayRound } from "../making/color.ts";
import { otherSide, redrawn, swapped } from "../making/modes.ts";
import { type Palette, paletteOf, plain, sideOf, SIGNS, styleOf, type Theme, withColors } from "../making/theme.ts";
import { seenOf } from "./seen.ts";

const SVG = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 20'>";
const MASK = "<mask id='fade'><path fill='#ffffff' d='M0 0h40v20z'/></mask>";
const SEA = "<path fill='#b9d9e6' d='M0 9h40v9z'/>";
const CLOUD = "<path fill='#fff' d='M3 3h4v4z'/>";
const BOAT = "<path fill='@accent' d='M9 9h3v3z'/>";

/** A light window with a sea drawn behind it. */
const BAY: Theme = {
    ...plain("Bay"),
    mode: "light",
    style: {
        light: {
            window: "#d7e8ef to #f6efe2 at 120",
            sheet: "#fbfdff",
            text: "#17293b",
            quiet: "#4f6273",
            accent: "#1f6fa8",
            folder: "#d98e2b",
            red: "#c2352b",
            weather: "petals",
        },
        scene: "own",
        corners: "round",
        drawings: { scene: `${SVG}${MASK}<g mask='url(#fade)'>${SEA}${CLOUD}${BOAT}</g></svg>` },
    },
};

/** A dark window with two colors in its accent. */
const EMBER: Theme = {
    ...plain("Ember"),
    mode: "dark",
    style: { dark: { window: "#1d1116", sheet: "#26171c", text: "#f7e9e4", accent: "#ff5c7a to #ffb347 at 90" } },
};

/** Light files in a dark window. */
const DEN: Theme = {
    ...plain("Den"),
    mode: "light",
    style: { light: { window: "#241a12", sheet: "#f6eddc", text: "#2a1f16", accent: "#2f6b4a", card: "#5a3d28" } },
};

const LOOKS = [BAY, EMBER, DEN];

const isForDark = ({ mode }: Theme): boolean => mode === "dark";

/** `theme` with the side that it isn't made for, too. */
const both = (theme: Theme): Theme => otherSide(theme, isForDark(theme), seenOf(theme, isForDark(theme)));

/** A side with any colors at all, on which the text can be read. */
function anySide(seed: number, isDarkSide: boolean): Palette {
    const { between, does } = dice(seed);
    const any = (least: number, most: number, c = 0.25) =>
        colorOf({ l: between(least, most), c: between(0, c), h: between(0, 360) });
    const ground = () => (isDarkSide ? any(0.1, 0.32, 0.09) : any(0.86, 1, 0.09));
    const sheet = ground();
    const others = ["accent", "folder", ...SIGNS].filter(() => does(0.7)).map((key) => [key, any(0.3, 0.9)]);
    const window = does(0.5) ? `${ground()} to ${ground()} at 90` : ground();
    return { window, sheet, text: readable(any(0, 1, 0.05), [sheet], 7), ...Object.fromEntries(others) };
}

/** All that a side of `theme` names is plain to read on it. */
function assertRead(theme: Theme, isDarkSide: boolean, what = theme.name): void {
    const [seen, named] = [seenOf(theme, isDarkSide), paletteOf(theme, isDarkSide)];
    assert.equal(isDark(seen.sheet), isDarkSide, what);
    const window = colorsOf(seen.window).filter((color) => isDark(color) === isDarkSide);
    const read = (key: string, least: number, grounds = [seen.sheet]) => {
        for (const color of named[key] ? colorsOf(named[key]) : []) {
            for (const ground of grounds) assert.ok(contrast(color, ground) >= least, `${key}, ${what}`);
        }
    };
    read("text", 7, [seen.sheet, ...window]);
    read("quiet", 4.5);
    for (const key of ["accent", ...SIGNS]) read(key, 3);
}

test("the other side can be read and is truly light or dark, whatever the good one is like", () => {
    for (const theme of LOOKS) assertRead(both(theme), !isForDark(theme));
    for (let seed = 1; seed <= 200; seed += 1) {
        const isDarkSide = seed % 2 === 0;
        const any = withColors(plain("Any"), isDarkSide, anySide(seed, isDarkSide));
        assertRead(both({ ...any, mode: isDarkSide ? "dark" : "light" }), !isDarkSide, `seed ${seed}`);
    }
});

test("the good side stays as it was, and the theme is for both", () => {
    for (const theme of LOOKS) {
        const before = JSON.stringify(theme);
        const made = both(theme);
        assert.deepEqual(sideOf(made, isForDark(theme)), sideOf(theme, isForDark(theme)));
        assert.equal("mode" in made, false);
        assert.equal(styleOf(made).corners, styleOf(theme).corners);
        assert.equal(JSON.stringify(theme), before);
    }
});

const hueOf = (fill: string): number => lchOf(colorsOf(fill)[0]).h;

function assertAkin(one: string, other: string): void {
    assert.ok(Math.abs(wayRound(hueOf(one), hueOf(other))) < 30, `${one} and ${other}`);
    assert.equal(colorsOf(one).length, colorsOf(other).length);
}

test("both sides are of one family", () => {
    for (const theme of LOOKS) {
        const { light, dark } = styleOf(both(theme));
        assertAkin(light.accent, dark.accent);
    }
    assert.equal(styleOf(both(BAY)).dark.weather, "petals");
});

test("a scene gets a night of its own, with its masks and the theme's colors as they were", () => {
    const { drawings } = styleOf(both(BAY));
    assert.equal(drawings.scene, styleOf(BAY).drawings.scene);
    const night: string = drawings["scene-dark"];
    assert.ok(night.includes(MASK) && night.includes(BOAT));
    const [sea, cloud] = [...night.replace(MASK, "").matchAll(/#[\da-f]{6}/g)].map(([color]) => lchOf(color).l);
    assert.ok(sea < cloud && cloud < 0.4, `${sea} and ${cloud}`);
});

test("a theme with two scenes keeps them", () => {
    const drawings = { ...styleOf(BAY).drawings, "scene-dark": `${SVG}${CLOUD}</svg>` };
    const theme: Theme = { ...BAY, style: { ...BAY.style, drawings } };
    assert.deepEqual(styleOf(both(theme)).drawings, drawings);
});

test("swapped, each side has the family of the other", () => {
    const theme = withColors(withColors(plain("Tide"), false, sideOf(BAY, false)), true, sideOf(EMBER, true));
    const made = swapped(theme);
    assertAkin(styleOf(made).light.accent, styleOf(EMBER).dark.accent);
    assertAkin(styleOf(made).dark.accent, styleOf(BAY).light.accent);
    for (const isDarkSide of [false, true]) assertRead(made, isDarkSide);

    assert.equal(swapped(BAY).mode, "dark");
    assertRead(swapped(BAY), true);
});

test("in a drawing each color is changed, and nothing that only looks like one", () => {
    const drawing = `${SVG}<path id='abc' fill='#abc' stroke='#AABBCC'/><use href='#abc' fill='url(#abc)'/></svg>`;
    const heard = new Set<string>();
    const { sign } = redrawn({ sign: drawing }, (color) => {
        heard.add(color.toLowerCase());
        return "#101010";
    });
    assert.deepEqual([...heard], ["#aabbcc"]);
    assert.ok(sign.includes("fill='#101010' stroke='#101010'") && sign.includes("href='#abc' fill='url(#abc)'"));
});
