// The drawings that the plugin makes: each is the same for the same seed, in the theme's colors and as large as its use
// needs it, and a theme that is given one shows it and stays as it was in all else.

import assert from "node:assert/strict";
import { test } from "node:test";
import { dressed, type Maker, MAKERS, type Use, usual } from "../making/drawn/index.ts";
import { plain, sideOf, styleOf, type Theme } from "../making/theme.ts";

const SIDES = ["light", "dark"] as const;
const DRAWING = "<svg viewBox='0 0 8 8'><path d='M0 0h8v8z' fill='@accent'/></svg>";

/** Each use of each maker. */
function each(check: (maker: Maker, use: Use, name: string) => void) {
    for (const maker of MAKERS) for (const use of maker.uses) check(maker, use, `${maker.id} as a ${use}`);
}

/** How wide and how high a drawing is. */
const sizeOf = (svg: string) => (/viewBox='0 0 (\d+) (\d+)'/.exec(svg) ?? []).slice(1).map(Number);

/** What `theme` shows on a side for each use: which scene and pattern, and what is behind the head. */
function shown(theme: Theme, side: "light" | "dark") {
    const { drawings = {}, headCover, ...style } = styleOf(theme);
    const drawnFor = (use: Use) => drawings[`${use}-${side}`] ?? drawings[use];
    const own = (use: "scene" | "pattern") => {
        const kind =
            style[`${use}Strength`] === 0 ? "none" : (sideOf(theme, side === "dark")[use] ?? style[use] ?? "none");
        return kind === "own" ? drawnFor(use) : kind;
    };
    const cover = headCover === "scene" ? (drawnFor("head") ?? "the scene") : (headCover ?? "none");
    // One part of a hundred of a color is there for Glint, and not for anybody to see.
    const head = cover.includes("fill-opacity='.01'") ? "none" : cover;
    return { scene: cover === "the scene" ? "in the head" : own("scene"), pattern: own("pattern"), head };
}

test("each maker has words of its own, and sliders that begin between their ends", () => {
    assert.ok(MAKERS.length >= 16 && MAKERS.length <= 22);
    for (const words of [
        MAKERS.map(({ id }) => id),
        MAKERS.map(({ label }) => label),
        MAKERS.map(({ detail }) => detail),
    ]) {
        assert.equal(new Set(words).size, MAKERS.length);
    }
    for (const { id, sliders } of MAKERS) {
        assert.equal(new Set(sliders.map(({ id }) => id)).size, sliders.length, id);
        for (const { least, usual, most, label } of sliders)
            assert.ok(least <= usual && usual <= most, `${id}: ${label}`);
    }
});

test("the same seed draws the same, and another one something else", () => {
    each((maker, use, name) => {
        const draw = (seed: number) => maker.draw({ use, seed, values: usual(maker) });
        assert.equal(draw(7), draw(7), name);
        assert.notEqual(draw(7), draw(8), name);
    });
});

test("each slider has something to say in each use", () => {
    each((maker, use, name) => {
        for (const { id, least, most } of maker.sliders) {
            const draw = (value: number) => maker.draw({ use, seed: 3, values: { ...usual(maker), [id]: value } });
            assert.notEqual(draw(least), draw(most), `${id} of ${name}`);
        }
    });
});

test("what isn't said is as usual, and what is past the end of a slider is at its end", () => {
    each((maker, use, name) => {
        const draw = (values: Record<string, number>) => maker.draw({ use, seed: 5, values });
        const at = (end: "least" | "most", past: number) =>
            Object.fromEntries(maker.sliders.map((slider) => [slider.id, slider[end] + past]));
        assert.equal(draw({}), draw(usual(maker)), name);
        assert.equal(draw(at("least", -1000)), draw(at("least", 0)), name);
        assert.equal(draw(at("most", 1000)), draw(at("most", 0)), name);
    });
});

test("a drawing is as large as its use needs it, and a tile has whole sides", () => {
    each((maker, use, name) => {
        for (const end of ["least", "usual", "most"] as const) {
            const values = Object.fromEntries(maker.sliders.map((slider) => [slider.id, slider[end]]));
            const [wide, high] = sizeOf(maker.draw({ use, seed: 11, values }));
            if (use === "scene") assert.deepEqual([wide, high], [1600, 1000], name);
            if (use === "head") assert.deepEqual([wide, high], [2000, 100], name);
            if (use === "pattern")
                assert.ok(
                    [wide, high].every((side) => side % 4 === 0 && side <= 1600),
                    name,
                );
        }
    });
});

test("a drawing has the colors of the theme, and no more letters than Glint reads", () => {
    const roles = "accent|second|text|quiet|folder|window|red|orange|yellow|green|teal|blue|purple|pink|color";
    const known = new RegExp(`^(none|#000000|#ffffff|url\\(#\\w+\\)|@(${roles})(-[1-9]\\d?)?)$`);
    each((maker, use, name) => {
        for (const end of ["least", "usual", "most"] as const) {
            const values = Object.fromEntries(maker.sliders.map((slider) => [slider.id, slider[end]]));
            const svg = maker.draw({ use, seed: 13, values });
            for (const [, color] of svg.matchAll(/(?:fill|stroke|stop-color)='([^']+)'/g))
                assert.match(color, known, name);
            assert.ok(svg.includes("@") && !/NaN|Infinity|undefined/.test(svg), name);
            assert.ok(svg.length < (end === "usual" ? 28 : 64) * 1024, name);
        }
    });
});

/** Themes that show their scene in the head, have none, hide what they have, or are otherwise on each side. */
const THEMES: readonly Theme[] = [
    plain("Plain"),
    { ...plain("Peaks"), style: { scene: "peaks", headCover: "scene", pattern: "dots", corners: "round" } },
    {
        ...plain("Hidden"),
        style: { scene: "sea", sceneStrength: 0, pattern: "own", patternStrength: 0, head: "hidden" },
    },
    {
        ...plain("Two sides"),
        style: {
            scene: "own",
            headCover: "scene",
            drawings: { scene: "<svg/>", "scene-dark": "<svg />", "head-dark": "<svg  />", moon: "<svg   />" },
            light: { window: "#ffeedd", pattern: "waves" },
            dark: { window: "#221100", scene: "city" },
        },
    },
];

test("a theme shows the drawing that it is given on both sides, and all else as before", () => {
    for (const theme of THEMES) {
        for (const use of ["scene", "pattern", "head"] as const) {
            const next = dressed(theme, use, DRAWING);
            for (const side of SIDES) {
                const name = `${use} of ${theme.name} in the ${side}`;
                const [was, is] = [shown(theme, side), shown(next, side)];
                assert.equal(is[use], DRAWING, name);
                if (use !== "pattern") assert.equal(is.pattern, was.pattern, name);
                if (use === "pattern") assert.deepEqual([is.scene, is.head], [was.scene, was.head], name);
                assert.equal(sideOf(next, side === "dark").window, sideOf(theme, side === "dark").window, name);
            }
            assert.equal(styleOf(next).corners, styleOf(theme).corners);
            assert.equal(styleOf(next).drawings.moon, styleOf(theme).drawings?.moon);
        }
    }
});

test("a drawing for one side is seen there, and the other side has none of it", () => {
    for (const theme of THEMES) {
        for (const use of ["scene", "pattern", "head"] as const) {
            for (const [side, other] of [SIDES, [...SIDES].reverse()]) {
                const next = dressed(theme, use, DRAWING, side);
                const name = `${use} of ${theme.name} in the ${side} alone`;
                assert.equal(shown(next, side)[use], DRAWING, name);
                assert.deepEqual(shown(next, other), shown(theme, other), name);
            }
        }
    }
});

test("the head comes back if it was hidden, and the theme that is given stays as it is", () => {
    const before = JSON.stringify(THEMES);
    for (const theme of THEMES) {
        for (const side of [undefined, ...SIDES]) {
            assert.notEqual(styleOf(dressed(theme, "head", DRAWING, side)).head, "hidden");
            assert.equal(styleOf(dressed(theme, "pattern", DRAWING, side)).head, styleOf(theme).head);
            dressed(theme, "scene", DRAWING, side);
        }
    }
    assert.equal(JSON.stringify(THEMES), before);
});
