// The effects: each changes a whole look evenly, leaves it readable, and leaves what the theme draws itself. Those that
// have something live on the window are tested in living.test.ts.

import assert from "node:assert/strict";
import { test } from "node:test";
import { colorsOf, contrast, distance, fillOf, isColor, isDark, middle } from "../making/color.ts";
import { applied, type Effect, EFFECTS as ALL, GROUPS } from "../making/effects.ts";
import { OPTIONS } from "../making/options.ts";
import { FILLS, paletteOf, PLAIN, plain, sideOf, SIGNS, styleOf, type Theme, withStyle } from "../making/theme.ts";
import { seenOf } from "./seen.ts";

const EFFECTS = ALL.filter(({ group }) => group !== "life");

const seen = (theme: Theme) => ({ light: seenOf(theme, false), dark: seenOf(theme, true) });
const made = (effect: Effect, theme: Theme, strength: number) => effect.make(theme, strength, seen(theme));

/** Grounds of two colors, a dark sidebar beside light files, a light one beside dark files, and drawings of its own. */
const HARBOR: Theme = {
    glint: "theme",
    version: 1,
    name: "Harbor",
    author: "Ada",
    headFont: "Cambria",
    style: {
        corners: "round",
        cornerRows: "square",
        head: "huge",
        headCover: "scene",
        scene: "own",
        pattern: "waves",
        patternStrength: 40,
        emblem: "anchor",
        stickers: [{ draw: "gull", x: 80, y: 10 }],
        drawings: { scene: "<svg/>", gull: "<svg/>", "head-dark": "<svg/>" },
        light: {
            window: "#dbe7f1 to #f7e6d6 at 120",
            sidebar: "#12283a to #1d1a33",
            sheet: "#fbfcfe",
            text: "#14202c",
            accent: "#0b6aa8 to #8a3f9c at 90",
            selection: "#cfe3f3",
        },
        dark: {
            window: "#0d1822 to #2a1c2e at 120",
            sidebar: "#f3ead8",
            sheet: "#121e2a",
            text: "#e4edf5",
            accent: "#6cc1f5",
            toolbar: "#1f6f9f",
        },
    },
};
const ONLY_DARK: Theme = { ...plain("Night"), mode: "dark", style: { dark: { window: "#101014", accent: "#ffcc55" } } };
const THEMES: readonly Theme[] = [plain("Plain"), HARBOR, ONLY_DARK];

/** Each effect on each theme, so much of it. */
function each(strengths: readonly number[], check: (theme: Theme, was: Theme, what: string, strength: number) => void) {
    for (const effect of EFFECTS) {
        for (const theme of THEMES) {
            for (const strength of strengths) {
                check(made(effect, theme, strength), theme, `${effect.id} ${strength} on ${theme.name}`, strength);
            }
        }
    }
}

/** How well `text` is read on `ground` where that is hardest. */
const worst = (text: string, ground: string): number =>
    Math.min(...colorsOf(text).flatMap((color) => colorsOf(ground).map((other) => contrast(color, other))));

test("each effect has a name of its own and a group", () => {
    assert.ok(EFFECTS.length >= 24 && EFFECTS.length <= 31, `${EFFECTS.length} effects`);
    for (const key of ["id", "label", "detail"] as const) {
        assert.equal(new Set(ALL.map((effect) => effect[key])).size, ALL.length, key);
    }
    assert.deepEqual(
        [...new Set(ALL.map(({ group }) => group))],
        GROUPS.map(({ id }) => id),
    );
});

test("all can be read, however much of an effect there is", () => {
    each([1, 30, 55, 80, 100], (theme, _was, what) => {
        for (const isDarkSide of [false, true]) {
            const named = paletteOf(theme, isDarkSide);
            if (!named.sheet) continue;
            const grounds = ["window", "sheet", "panel", "sidebar"].filter((key) => {
                return named[key] && isDark(middle(named[key])) === isDarkSide;
            });
            for (const ground of grounds) {
                for (const key of ["text", "quiet"]) {
                    const read = worst(named[key], named[ground]);
                    assert.ok(read >= 4.48, `${what}: ${key} ${named[key]} on ${ground} ${named[ground]}: ${read}`);
                }
            }
            for (const key of ["accent", ...SIGNS]) {
                const read = worst(named[key], named.sheet);
                assert.ok(read >= 2.98, `${what}: ${key} ${named[key]} on ${named.sheet}: ${read}`);
            }
        }
    });
});

test("the files of an open sheet can be read on the window, which they lie on", () => {
    const open = withStyle(HARBOR, { sheet: "open" });
    for (const effect of EFFECTS) {
        for (const colors of [false, true].map((isDarkSide) => paletteOf(made(effect, open, 100), isDarkSide))) {
            for (const key of ["text", "quiet", "accent", ...SIGNS]) {
                const read = worst(colors[key], middle(colors.window));
                assert.ok(read >= 2.98, `${effect.id}: ${key} ${colors[key]} on ${colors.window}: ${read}`);
            }
        }
    }
});

test("a ground that is light stays light, and a dark one dark", () => {
    each([50, 100], (theme, was, what) => {
        for (const isDarkSide of [false, true]) {
            const before = paletteOf(was, isDarkSide);
            const after = paletteOf(theme, isDarkSide);
            for (const key of ["window", "sidebar", "sheet"].filter((key) => before[key])) {
                assert.equal(isDark(middle(after[key])), isDark(middle(before[key])), `${what}: ${key}`);
            }
        }
    });
});

test("at 0 a theme is as it was, and from there its colors go evenly", () => {
    for (const effect of EFFECTS) {
        for (const theme of THEMES) {
            assert.deepEqual(made(effect, theme, 0), theme);
            for (const isDarkSide of [false, true]) {
                const start = seenOf(theme, isDarkSide);
                const steps = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((strength) => {
                    return paletteOf(made(effect, theme, strength), isDarkSide);
                });
                if (!steps[0].sheet) continue;
                for (const key of ["window", "sheet", "text", "quiet", "folder"]) {
                    const way = [start, ...steps].map((colors) => fillOf(colors[key]).from);
                    const whole = distance(way[0], way[way.length - 1]);
                    for (const [at, color] of steps.entries()) {
                        const step = distance(way[at], fillOf(color[key]).from);
                        // Near black, the next color that there is can be 0.05 away.
                        assert.ok(step <= whole * 0.2 + 0.05, `${effect.id} on ${theme.name}: ${key} at ${at * 10}`);
                    }
                }
            }
        }
    }
});

test("up to half of the way there is nothing new but colors, and then there is more", () => {
    const keysOf = (theme: Theme) => Object.keys({ ...theme, ...styleOf(theme) });
    const isMore = (key: string) => !["style", "light", "dark"].includes(key) && !OPTIONS[key]?.isLevel;
    for (const effect of EFFECTS) {
        const usual = keysOf(plain());
        const after = (strength: number) =>
            keysOf(made(effect, plain(), strength)).filter((key) => !usual.includes(key));
        assert.deepEqual(after(49).filter(isMore), [], effect.id);
    }
    const count = EFFECTS.filter((effect) => keysOf(made(effect, plain(), 100)).some((key) => key in OPTIONS)).length;
    assert.ok(count >= 24, `${count} bring something`);
});

test("what a theme says of itself and what it draws stays", () => {
    each([60, 100], (theme, was, what) => {
        for (const key of ["glint", "version", "name", "author", "mode"] as const) {
            assert.equal(theme[key], was[key], `${what}: ${key}`);
        }
        for (const key of ["drawings", "stickers", "emblem"]) {
            assert.deepEqual(styleOf(theme)[key], styleOf(was)[key], `${what}: ${key}`);
        }
    });
    for (const effect of EFFECTS) {
        const { scene, head, headCover } = styleOf(made(effect, HARBOR, 100));
        assert.deepEqual([scene, head, headCover], ["own", "huge", "scene"], effect.id);
        assert.deepEqual(sideOf(made(effect, ONLY_DARK, 100), false), {}, `${effect.id}: a side that nobody sees`);
    }
});

test("an effect over that of Windows 11 is seen as it is on any other look", () => {
    const effect = (id: string) => EFFECTS.find((effect) => effect.id === id) ?? assert.fail(id);
    const fog = { ...plain("Dunes"), style: { scene: "dunes", sceneStrength: 80 } };
    const over = (theme: Theme, id: string) => styleOf(made(effect(id), made(effect("windows-11"), theme, 100), 100));
    // Of the window's color something is to be seen, and its icons are flat ones as on Glint's own look.
    assert.equal(styleOf(made(effect("windows-11"), plain("Plain"), 100)).desktop, 100);
    const sepia = over(plain("Plain"), "sepia");
    assert.deepEqual([sepia.desktop, sepia.icons], [18, "flat"]);
    // The scene that Windows' look has put away makes room for the effect's own.
    const under = over(fog, "under-water");
    const alone = styleOf(made(effect("under-water"), plain("Plain"), 100));
    assert.deepEqual([under.scene, under.sceneStrength], [alone.scene, alone.sceneStrength]);
    assert.equal(styleOf(made(effect("under-water"), fog, 100)).scene, "dunes");
});

test("a sheet that comes with an effect has the effect's color, and not the window's that it lay on", () => {
    const windows = EFFECTS.find(({ id }) => id === "windows-11") ?? assert.fail();
    const open: Theme = { ...plain("Open"), style: { sheet: "open" } };
    const sheets = [open, plain("Plain")].map((theme) => paletteOf(made(windows, theme, 100), true).sheet);
    assert.equal(sheets[0], sheets[1]);
});

test("Glint knows all that an effect writes", () => {
    const beside = ["light", "dark", "stickers", "drawings"];
    each([1, 50, 75, 100], (theme, _was, what) => {
        for (const [key, value] of Object.entries(styleOf(theme)).filter(([key]) => !beside.includes(key))) {
            const { of = [], isLevel } = OPTIONS[key];
            const isKnown = isLevel
                ? Number.isInteger(value) && value >= 0 && value <= 100
                : of.length < 2 || of.includes(value);
            assert.ok(isKnown, `${what}: ${key} is ${value}`);
        }
        for (const [key, fill] of [false, true].flatMap((isDark) => Object.entries(paletteOf(theme, isDark)))) {
            const isOne = (PLAIN as readonly string[]).includes(key);
            assert.ok(isOne ? isColor(fill) : (FILLS as readonly string[]).includes(key), `${what}: ${key} is ${fill}`);
            assert.ok(colorsOf(fill).every(isColor), `${what}: ${key} is ${fill}`);
        }
    });
});

test("the same gives the same, and nothing that is given is changed", () => {
    const frozen = <T>(value: T): T => {
        if (typeof value === "object" && value !== null) Object.values(Object.freeze(value)).forEach(frozen);
        return value;
    };
    const theme = frozen(structuredClone(HARBOR));
    const colors = frozen(seen(theme));
    for (const effect of EFFECTS) {
        assert.deepEqual(effect.make(theme, 70, colors), effect.make(theme, 70, colors), effect.id);
    }
});

test("effects go one after another, and what isn't known is left out", async () => {
    const [warmer, noir] = ["warmer", "noir"].map((id) => EFFECTS.find((effect) => effect.id === id)!);
    const chosen = [
        { id: "warmer", strength: 40 },
        { id: "no such effect", strength: 100 },
        { id: "vapor", strength: 0 },
        { id: "noir", strength: 70 },
    ];
    assert.deepEqual(await applied(HARBOR, chosen, seen), made(noir, made(warmer, HARBOR, 40), 70));
    assert.deepEqual(await applied(HARBOR, chosen.slice(1, 3), seen), HARBOR);
});
