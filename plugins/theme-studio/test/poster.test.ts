// A poster is whole whatever a theme is called and has drawn, and what is written on it can be read.

import assert from "node:assert/strict";
import { test } from "node:test";
import { dice } from "../making/chance.ts";
import { colorOf, colorsOf, contrast } from "../making/color.ts";
import { lookOf, nameFill } from "../making/poster/look.ts";
import { shapesOf } from "../making/poster/tunes.ts";
import { wideOf } from "../making/poster/words.ts";
import { drawnWindow, poster, type Shape } from "../making/poster.ts";
import { plain, type Theme, withColors, withStyle } from "../making/theme.ts";
import { seenOf } from "./seen.ts";

const SHAPES: readonly Shape[] = ["wide", "tall"];
const words = { by: "by Ada", made: "Made in Glint" };
const drawn = (theme: Theme, shape: Shape, isDark = false) => poster(theme, seenOf(theme, isDark), shape, words);

/** Every text on a poster: how large it is and what it says. */
const textsOf = (svg: string) =>
    [...svg.matchAll(/<text [^>]*? font-size="([\d.]+)"[^>]*>([^<]*)<\/text>/g)].map(([, size, text]) => {
        return { size: Number(size), text };
    });

/** Goes through all tags: each ends where it should, each name is there once, and each that is called is there. */
function checked(svg: string): void {
    assert.ok(!/NaN|undefined|Infinity/.test(svg));
    const [open, names]: [string[], string[]] = [[], []];
    let deepest = 0;
    for (const [, end, name, says, isAlone] of svg.matchAll(/<(\/?)([a-z]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>/gi)) {
        if (end) assert.equal(open.pop()?.split(" ")[0], name);
        else if (!isAlone) open.push(`${name} ${says}`);
        const [, id] = / id="([^"]*)"/.exec(says) ?? [];
        if (id) names.push(id);
        deepest = Math.max(deepest, open.filter((one) => one.includes("clip-path=")).length);
    }
    assert.deepEqual(open, []);
    assert.equal(new Set(names).size, names.length);
    for (const [, id] of svg.matchAll(/(?:url\(|href=")#([^)"]+)/g)) assert.ok(names.includes(id), id);
    // Some programs lose a part of what is within three.
    assert.ok(deepest <= 2);
}

test("a poster has its size, is the same each time, and leaves the theme as it is", () => {
    const theme = withColors(plain("Tide"), true, { window: "#04141f to #102a40 at 90", accent: "#30c0d0" });
    const before = structuredClone(theme);
    assert.match(drawn(theme, "wide", true), /^<svg [^>]*viewBox="0 0 1600 900" width="1600" height="900">/);
    assert.match(drawn(theme, "tall", true), /^<svg [^>]*viewBox="0 0 1080 1350" width="1080" height="1350">/);
    for (const shape of SHAPES) assert.equal(drawn(theme, shape, true), drawn(theme, shape, true));
    assert.deepEqual(theme, before);
});

test("nothing on a poster lies over what the sidebar keeps clear, and that is never more than a third of it", () => {
    const drawings = { moon: "<svg viewBox='0 0 9 9'><circle cx='4' cy='4' r='3' fill='#123456'/></svg>" };
    const stuck = (size: number, keepsClear: boolean) => {
        const moon = { draw: "own:moon", on: "sidebar", at: "bottom", x: 0, y: 0, size, keepsClear };
        return drawn(withStyle(plain("Tide"), { drawings, stickers: [moon] }), "wide");
    };
    const shapes = (svg: string) => svg.match(/<(?:path|rect|circle|line)/g)?.length ?? 0;
    assert.ok(shapes(stuck(110, true)) < shapes(stuck(110, false)));
    assert.match(stuck(110, true), /#123456/);
    assert.doesNotMatch(stuck(900, true), /#123456/);
});

test("Settings are at the foot of the sidebar, but for a poster that has its folder there", () => {
    const gear = "<svg viewBox='0 0 24 24'><circle cx='12' cy='12' r='9' fill='#654321'/></svg>";
    const theme = withStyle(plain("Tide"), { drawings: { "place-settings": gear }, tabs: "top" });
    for (const svg of [drawnWindow(theme, seenOf(theme, false)), drawn(theme, "wide")]) assert.match(svg, /#654321/);
    assert.doesNotMatch(drawn(theme, "tall"), /#654321/);
});

test("with tabs in the title bar the sidebar's own color begins under the rows that are there", () => {
    const own = (tabs: string) => {
        const theme = withStyle(plain("Tide"), { tabs, dark: { sidebar: "#7a1040" } });
        const [, way] = /<path d="([^"]*)" fill="#7a1040"/.exec(drawn(theme, "wide", true)) ?? [];
        return Math.min(
            ...[...(way ?? assert.fail(tabs)).matchAll(/M[\d.-]+[ ,]([\d.-]+)/g)].map(([, y]) => Number(y)),
        );
    };
    assert.ok(own("title") > own("sidebar") + 40, `${own("title")} and ${own("sidebar")}`);
});

test("a sticker that wants more room than there is isn't on a poster", () => {
    const drawings = { moon: "<svg viewBox='0 0 9 9'><circle cx='4' cy='4' r='3' fill='#123456'/></svg>" };
    const stuck = (room: number) =>
        withStyle(plain("Tide"), { drawings, stickers: [{ draw: "own:moon", on: "window", room }] });
    for (const shape of SHAPES) {
        assert.match(drawn(stuck(0), shape), /#123456/);
        assert.doesNotMatch(drawn(stuck(4000), shape), /#123456/);
    }
});

test("any name is there from its first letter to its last, and fits", () => {
    const names = [
        "Ink",
        "The Long Way Home Through The Snow",
        "Donaudampfschifffahrtsgesellschaft",
        "<b>&",
        "قصر",
        "墨韵",
        "🌵 Mesa",
    ];
    for (const name of names) {
        for (const shape of SHAPES) {
            const svg = drawn(plain(name), shape);
            checked(svg);
            const lines = textsOf(svg).filter(({ size }) => size > 40);
            const [size, wide] = [lines[0].size, shape === "wide" ? 1600 : 1080];
            const said = lines.map(({ text }) => text.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(code)));
            assert.equal(said.join(" "), name);
            for (const line of said) assert.ok(wideOf(line, "Segoe UI", 600) * size <= wide - 120, `${name}, ${shape}`);
        }
    }
});

test("nobody who made it and nothing about it leave no words", () => {
    const theme = plain("Tide");
    const count = (by: string) => textsOf(poster(theme, seenOf(theme, false), "wide", { by, made: "" })).length;
    assert.equal(count("by Ada") - count(""), 1);
    assert.equal(count(" "), count(""));
});

test("a theme's own drawings are on it in its colors, and only what is a shape in them", () => {
    const art = (id: string) =>
        `<svg viewBox='0 0 48 48' onload='go()'><script>go()</script>` +
        `<defs><clipPath id='${id}'><path d='M0 0h48v48z'/></clipPath></defs><g clip-path='url(#${id})'>` +
        `<rect id='mark' x='4' y='4' width='9' height='9' fill='#00ff00'/>` +
        `<circle r='9' fill='@accent' style='x:url(https://a.b/c)'/><image href='https://a.b/c.png'/></g></svg>`;
    const names = ["scene", "pattern", "folder", "file", "place", "head", "cat"];
    const theme = withStyle(withColors(plain("Zoo"), false, { accent: "#aa1155" }), {
        drawings: Object.fromEntries(names.map((name) => [name, art("a")])),
        stickers: ["window", "head", "files", "top"].map((on) => ({ draw: "own:cat", on, turn: 9 })),
        emblem: "own:cat",
        headCover: "scene",
        pattern: "own",
        scene: "own",
    });
    for (const shape of SHAPES) {
        const svg = drawn(theme, shape);
        checked(svg);
        assert.ok(!/<(script|image)|onload|style=|a\.b/.test(svg));
        // The place for a sign is never seen itself.
        assert.ok(!/<rect [^>]*#00ff00/.test(svg));
        assert.match(svg, / id="scene-/);
        assert.match(svg, / id="tile-/);
        assert.match(svg, /<circle r="9" fill="#aa1155"\/>/);
    }
});

test("the name and the names of the colors can be read, whatever the colors are", () => {
    for (let seed = 1; seed <= 60; seed += 1) {
        const { between, one } = dice(seed);
        const isDark = seed % 2 > 0;
        const color = (from: number, to: number, most: number) =>
            colorOf({ l: between(from, to), c: between(0, most), h: between(0, 360) });
        const colored = withColors(plain(`Any ${seed}`), isDark, {
            window: isDark ? color(0.1, 0.3, 0.06) : color(0.85, 1, 0.06),
            accent: seed % 3 > 0 ? color(0, 1, 0.3) : `${color(0, 1, 0.3)} to ${color(0, 1, 0.3)} at 90`,
            folder: color(0, 1, 0.3),
        });
        const theme = withStyle(colored, {
            corners: one(["square", "soft", "full"]),
            scene: one(["none", "city", "sea"]),
        });
        const svg = drawn(theme, one(SHAPES), isDark);
        checked(svg);
        const chips = [
            ...svg.matchAll(/<rect [^>]*fill="(#[\da-f]{6})"\/><text [^>]*fill="(#[\da-f]{6})">#[\dA-F]{6}</gi),
        ];
        assert.ok(chips.length >= 3);
        for (const [, ground, ink] of chips)
            assert.ok(contrast(ground, ink) >= 4.45, `${ink} on ${ground}, seed ${seed}`);

        const look = lookOf(theme, seenOf(theme, isDark));
        const stage = { wide: 1600, high: 900, top: 340, foot: 812, words: { right: 700, foot: 500 } };
        const shapes = shapesOf(look, { ...stage, said: { x: 64, y: 380, wide: 300, high: 100 } });
        const inks = colorsOf(nameFill(look));
        const all = `${shapes}${[...look.defs.values()].join("")}`.match(/#[\da-f]{6}/gi) ?? [];
        assert.ok(all.length > 0);
        for (const ground of all) {
            for (const ink of inks) assert.ok(contrast(ink, ground) >= 2, `${ink} on ${ground}, seed ${seed}`);
        }
    }
});
