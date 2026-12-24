// The effects that have something live on the window: they leave the colors and what the theme has stuck on it, bring
// only what Glint can draw, and little of it with a little of them.

import assert from "node:assert/strict";
import { test } from "node:test";
import { ALIVE } from "../making/effects/alive/index.ts";
import { EFFECTS } from "../making/effects.ts";
import { plain, styleOf, type Theme, withStyle } from "../making/theme.ts";
import { seenOf } from "./seen.ts";

/** One thing on the window, as a theme says it. */
type Said = Record<string, unknown> & { draw: string };

const LIVING = EFFECTS.filter(({ group }) => group === "life");
const seen = (theme: Theme) => ({ light: seenOf(theme, false), dark: seenOf(theme, true) });
const made = (id: string, theme: Theme, strength: number): Theme =>
    LIVING.find((effect) => effect.id === id)!.make(theme, strength, seen(theme));
const stuck = (theme: Theme): Said[] => styleOf(theme).stickers ?? [];

/** A theme with a cat of its own, which is still there afterwards. */
const CAT = withStyle(plain("Cat"), {
    corners: "round",
    light: { accent: "#0b6aa8" },
    stickers: [{ draw: "own:cat", at: "bottom-start", x: 4, y: 0 }],
    drawings: { cat: "<svg/>" },
});

test("with all of an effect all of it is there, and before that the first of it", () => {
    for (const { id, things } of ALIVE) {
        const count = (strength: number) => stuck(made(id, plain(), strength)).length;
        assert.deepEqual([count(0), count(1), count(100)], [0, 1, things.length], id);
        const steps = [20, 40, 60, 80, 100].map(count);
        assert.deepEqual(
            [...steps].sort((one, other) => one - other),
            steps,
            id,
        );
        const [little] = stuck(made(id, plain(), 5));
        const [all] = stuck(made(id, plain(), 100));
        assert.equal(little.draw, all.draw, id);
        assert.ok(Number(little.strength) < Number(all.strength), id);
    }
});

test("the colors, the shapes and what is stuck on the window already stay", () => {
    for (const { id, things } of ALIVE) {
        const { stickers, drawings, ...rest } = styleOf(made(id, CAT, 100));
        const { stickers: before, drawings: drawn, ...others } = styleOf(CAT);
        assert.deepEqual(rest, others, id);
        assert.deepEqual(stickers.slice(things.length), before, `${id}: what was there lies over it`);
        assert.equal(drawings.cat, drawn.cat, id);
    }
});

test("an effect that is put on again is there once", () => {
    for (const { id } of ALIVE) {
        assert.deepEqual(made(id, made(id, CAT, 100), 60), withStyle(made(id, CAT, 60), {}), id);
    }
});

test("no two effects have drawings of the same name, and each drawing is shown", () => {
    const names = ALIVE.flatMap(({ drawings }) => Object.keys(drawings));
    assert.equal(new Set(names).size, names.length);
    for (const { id, drawings, things } of ALIVE) {
        const drawn = new Set(Object.keys(drawings).map((name) => name.replace(/-(dark|light)$/, "")));
        assert.deepEqual(drawn, new Set(things.map(({ draw }) => draw)), id);
        for (const [name, svg] of Object.entries(drawings)) {
            assert.match(name, /^[a-z][a-z0-9-]{0,39}$/);
            assert.ok(svg.length < 9_000, `${name} has ${svg.length} bytes`);
            assert.ok(!/NaN|undefined|Infinity/.test(svg), name);
        }
    }
});

test("Glint can read all that is said of them", () => {
    for (const { id } of ALIVE) {
        for (const one of [5, 55, 100].flatMap((strength) => stuck(made(id, plain(), strength)))) {
            for (const key of ["x", "y", "size", "turn", "strength", "room"]) {
                assert.ok(one[key] === undefined || Number.isInteger(one[key]), `${id}: ${key} is ${one[key]}`);
            }
            assert.ok(Number(one.size) >= 12 && Number(one.size) <= 1000, `${id}: size ${one.size}`);
            assert.ok(Number(one.strength) > 0 && Number(one.strength) <= 100, `${id}: strength ${one.strength}`);
        }
    }
});

test("a theme that has no room for more stays as it is", () => {
    const full = withStyle(plain("Full"), {
        stickers: Array.from({ length: 22 }, (_, nth) => ({ draw: "cat", x: nth, y: 0 })),
    });
    const crowded = withStyle(plain("Crowded"), {
        drawings: Object.fromEntries(Array.from({ length: 64 }, (_, nth) => [`a${nth}`, "<svg/>"])),
    });
    for (const { id } of ALIVE) {
        assert.equal(stuck(made(id, full, 100)).length, 24, id);
        assert.deepEqual(made(id, crowded, 100), crowded, id);
    }
});
