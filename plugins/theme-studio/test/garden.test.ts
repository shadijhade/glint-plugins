// Children can be read however wild they are, have what is locked from their first parent, and are as much like their
// parents as they are asked to be.

import assert from "node:assert/strict";
import { test } from "node:test";
import { colorsOf, contrast, isDark } from "../making/color.ts";
import { children, likeness } from "../making/garden.ts";
import { sidesOf } from "../making/modes.ts";
import { OPTIONS } from "../making/options.ts";
import {
    isSame,
    paletteOf,
    type Part,
    PARTS,
    plain,
    SIGNS,
    styleOf,
    taken,
    textOfLook,
    type Theme,
} from "../making/theme.ts";
import { seenOf } from "./seen.ts";

const drawn = (color: string): string =>
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 20'><path fill='${color}' d='M0 9h40v9z'/></svg>`;

/** For both sides, with round shapes and a boat as its emblem. */
const BAY: Theme = {
    ...plain("Bay"),
    font: "Corbel",
    style: {
        light: { window: "#d7e8ef to #f6efe2 at 120", sheet: "#fbfdff", text: "#17293b", accent: "#1f6fa8" },
        dark: { window: "#0d1c2b", sheet: "#12263a", text: "#e6f0f7", accent: "#7cc4ee", quiet: "#9fb4c4" },
        scene: "sea",
        corners: "round",
        icons: "glass",
        emblem: "own:boat",
        stickers: [{ draw: "own:boat", at: "bottom-end", x: 20, y: 6, size: 60 }],
        drawings: { boat: drawn("#1f6fa8") },
    },
};

/** For the dark alone, with hard shapes and something drawn behind the window. */
const EMBER: Theme = {
    ...plain("Ember"),
    mode: "dark",
    headFont: "Georgia",
    style: {
        dark: {
            window: "#1d1116",
            sheet: "#26171c",
            text: "#f7e9e4",
            accent: "#ff5c7a to #ffb347 at 90",
            pink: "#ff7fa0",
        },
        scene: "own",
        corners: "square",
        icons: "line",
        bar: "bottom",
        drawings: { scene: drawn("#3a1a22") },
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

const FAMILIES = [[BAY], [EMBER], [DEN], [plain()], [BAY, EMBER], [EMBER, DEN], [DEN, BAY, plain()]];

/** A dozen children. Glint says the colors of the parents alone, as those of the children aren't known before. */
const dozen = (parents: readonly Theme[], wild: number, seed = 1, locked: readonly Part[] = []): Theme[] =>
    children(parents, {
        count: 12,
        seed,
        wild,
        locked,
        seen(theme, isDarkSide) {
            assert.ok(parents.includes(theme));
            return seenOf(theme, isDarkSide);
        },
    });

test("the same seed gives the same children, and another one gives others", () => {
    for (const parents of FAMILIES) {
        const before = JSON.stringify(parents);
        const made = dozen(parents, 50);
        assert.equal(new Set(made.map(textOfLook)).size, 12);
        assert.deepEqual(dozen(parents, 50), made);
        assert.notDeepEqual(dozen(parents, 50, 2), made);
        assert.equal(JSON.stringify(parents), before);
    }
    assert.deepEqual(dozen([], 50), []);
});

function assertRead(theme: Theme, isDarkSide: boolean, what: string): void {
    const [{ sheet, text, quiet, window }, named] = [seenOf(theme, isDarkSide), paletteOf(theme, isDarkSide)];
    assert.equal(isDark(sheet), isDarkSide, what);
    const grounds = [sheet, ...colorsOf(window).filter((color) => isDark(color) === isDarkSide)];
    for (const ground of grounds) assert.ok(contrast(text, ground) >= 7, `${text} on ${ground}, ${what}`);
    assert.ok(contrast(quiet, sheet) >= 4.5, `${quiet} on ${sheet}, ${what}`);
    const signs = ["accent", ...SIGNS].flatMap((key) => (named[key] ? colorsOf(named[key]) : []));
    for (const color of signs) assert.ok(contrast(color, sheet) >= 3, `${color} on ${sheet}, ${what}`);
}

/** Whether an option can be what a theme says. It can also show one of the theme's own drawings. */
function isKnown([key, value]: [string, unknown]): boolean {
    const { of, isLevel } = OPTIONS[key] ?? {};
    if (isLevel) return Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 100;
    return !of || of.includes(String(value)) || String(value).startsWith("own:");
}

test("however wild children are, they can be read, and each option is one that there is", () => {
    for (const parents of FAMILIES) {
        for (const wild of [0, 40, 70, 100]) {
            for (const seed of [1, 2, 3]) {
                for (const [nth, child] of dozen(parents, wild, seed).entries()) {
                    const what = `${parents.map(({ name }) => name)} wild ${wild} seed ${seed} child ${nth}`;
                    for (const isDarkSide of sidesOf(child)) assertRead(child, isDarkSide, what);
                    const unknown = Object.entries(styleOf(child)).filter((option) => !isKnown(option));
                    assert.deepEqual(unknown, [], what);
                }
            }
        }
    }
});

test("what is locked stays as the first parent has it", () => {
    for (const parents of FAMILIES) {
        for (const part of PARTS) {
            for (const child of dozen(parents, 90, 4, [part])) {
                assert.ok(isSame(child, taken(child, parents[0], [part])), `${part} of ${parents[0].name}`);
            }
        }
        for (const child of dozen(parents, 90, 4, PARTS)) assert.ok(isSame(child, parents[0]), parents[0].name);
    }
});

test("each sign that a child shows has its drawing", () => {
    for (const child of [...dozen([BAY, EMBER], 40), ...dozen([DEN, BAY], 90)]) {
        const { emblem, stickers = [], drawings = {} } = styleOf(child);
        for (const sign of [emblem, ...stickers.map(({ draw }: { draw: string }) => draw)]) {
            if (sign?.startsWith("own:")) assert.ok(drawings[sign.slice(4)], sign);
        }
    }
});

test("the wilder children are, the less they are like their parent", () => {
    for (const parent of [BAY, EMBER, DEN, plain()]) {
        const [tame, some, wild] = [5, 45, 95].map((wild) => {
            const all = dozen([parent], wild).map((child) => likeness(parent, child, seenOf));
            return all.reduce((sum, each) => sum + each, 0) / all.length;
        });
        assert.ok(tame > 0.8 && tame > some && some > wild && wild < 0.6, `${parent.name}: ${tame} ${some} ${wild}`);
    }
});

test("children of two have something of each of them", () => {
    const made = dozen([BAY, EMBER], 0).map(styleOf);
    for (const key of ["corners", "icons"]) {
        const all = new Set(made.map((style) => style[key]));
        for (const parent of [BAY, EMBER]) assert.ok(all.has(styleOf(parent)[key]), `${key} of ${parent.name}`);
    }
});

test("a look is like itself, and as much like another one as that is like it", () => {
    const looks = [BAY, EMBER, DEN, plain()];
    for (const one of looks) {
        assert.equal(likeness(one, one, seenOf), 1);
        for (const other of looks.filter((look) => look !== one)) {
            const alike = likeness(one, other, seenOf);
            assert.equal(alike, likeness(other, one, seenOf));
            assert.ok(alike >= 0 && alike < 0.8, `${one.name} and ${other.name}: ${alike}`);
        }
    }
});
