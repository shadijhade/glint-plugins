// The effects that change the mood of a theme and leave it the colors that it has, more or less of them, or turned.

import { changed, lchOf, middle, strongest, wayRound } from "../color.ts";
import { made, tinted, to } from "./dyes.ts";
import type { Recipe } from "./filter.ts";

/** From this strength on a color is no gray. */
const COLORED = 0.03;

const turnedRound = made(({ h }) => ({ h: h + 180 }));
const gray = made(({ c }) => ({ c: c * 0.03 }));

export const MOOD: readonly Recipe[] = [
    {
        id: "warmer",
        label: "Warmer",
        detail: "More yellow and red in all colors",
        dyes: (isDark) => ({
            window: tinted(60, 0.075, 0.5),
            sheet: tinted(68, 0.038, 0.5),
            panel: tinted(68, isDark ? 0.048 : 0.03, 0.5),
            text: tinted(75, 0.04, 0.5),
            quiet: tinted(68, 0.065, 0.5),
            accent: tinted(45, 0.18, 0.4),
            sign: tinted(60, 0.16, 0.3),
            folder: tinted(65, 0.16, 0.35),
        }),
        keeps: 0.75,
    },
    {
        id: "cooler",
        label: "Cooler",
        detail: "More blue in all colors",
        dyes: (isDark) => ({
            window: tinted(248, 0.075, 0.5),
            sheet: tinted(248, isDark ? 0.045 : 0.024, 0.5),
            panel: tinted(248, isDark ? 0.055 : 0.016, 0.5),
            text: tinted(250, 0.03, 0.5),
            quiet: tinted(248, 0.065, 0.5),
            accent: tinted(248, 0.16, 0.45),
            sign: tinted(245, 0.14, 0.32),
            folder: tinted(240, 0.13, 0.45),
        }),
        keeps: 0.75,
    },
    {
        id: "calmer",
        label: "Calmer",
        detail: "Softer colors, and nothing that moves or shines",
        dyes: (isDark) => {
            const near = made(({ l, c }) => ({ l: l * 0.75 + (isDark ? 0.06 : 0.24), c: c * 0.5 }));
            return {
                window: near,
                sheet: near,
                panel: near,
                text: made(({ l, c }) => ({ l: isDark ? Math.min(l, 0.9) : Math.max(l, 0.33), c: c * 0.6 })),
                quiet: made(({ c }) => ({ c: c * 0.6 })),
                accent: made(({ l, c }) => ({ l: l * 0.7 + (isDark ? 0.23 : 0.16), c: c * 0.5 })),
                sign: made(({ l, c }) => ({ l: l * 0.6 + (isDark ? 0.3 : 0.24), c: c * 0.45 })),
            };
        },
        brings: {
            weather: "none",
            film: "none",
            glowStrength: 15,
            depth: "soft",
            lines: "soft",
            marks: "fill",
            motion: "slow",
        },
        keeps: 0.5,
    },
    {
        id: "bolder",
        label: "Bolder",
        detail: "Full colors, thick lines and heavy letters",
        dyes: (isDark) => {
            const full = (light: number) =>
                made(({ l, c, h }) => {
                    const now = isDark ? Math.max(l, light) : Math.min(l, light);
                    return { l: now, c: c < COLORED ? c : Math.max(c, strongest(now, h) * 0.95) };
                });
            return {
                window: made(({ l, c }) => ({ l: isDark ? l * 0.82 : l, c: Math.min(c * 1.6, 0.11) })),
                sheet: made(({ l, c }) => ({ l: isDark ? l * 0.85 : l + 0.012, c: c * 1.4 })),
                panel: made(({ c }) => ({ c: c * 1.5 })),
                text: made(({ l }) => ({ l: isDark ? l * 0.5 + 0.5 : l * 0.5 })),
                quiet: made(({ l }) => ({ l: isDark ? l + 0.06 : l - 0.06 })),
                accent: full(isDark ? 0.7 : 0.56),
                sign: full(isDark ? 0.72 : 0.6),
            };
        },
        brings: {
            glowStrength: 90,
            lines: "bold",
            headWeight: "heavy",
            marks: "solid",
            strokes: "thick",
            textWeight: "semibold",
            depth: "hard",
        },
    },
    {
        id: "pastel",
        label: "Pastel",
        detail: "Light and milky, as sugared almonds are",
        dyes: (isDark, seen) => {
            const h = [seen.window, seen.accent].map((fill) => lchOf(middle(fill))).find(({ c }) => c > 0.02)?.h ?? 330;
            // Yellow goes on to rose, and not to olive.
            const next = h > 20 && h < 140 ? h - 50 : h + 50;
            return isDark
                ? {
                      window: to(0.31, 0.045, h, 0.75, 0.9),
                      foot: to(0.36, 0.05, next, 0.75, 0.9),
                      at: 150,
                      sheet: to(0.3, 0.03, h, 0.75, 0.9),
                      panel: to(0.345, 0.035, h, 0.75, 0.9),
                      text: to(0.95, 0.018, h, 0.8),
                      quiet: to(0.8, 0.035, h, 0.8),
                      accent: made(({ l, c }) => ({ l: l * 0.3 + 0.6, c: Math.min(c, 0.095) })),
                      sign: made(({ l, c }) => ({ l: l * 0.25 + 0.63, c: Math.min(c, 0.09) })),
                  }
                : {
                      window: to(0.925, 0.045, h, 0.75, 0.9),
                      foot: to(0.945, 0.045, next, 0.75, 0.9),
                      at: 150,
                      sheet: to(0.982, 0.01, h, 0.75, 0.9),
                      panel: to(0.99, 0.006, h, 0.75, 0.9),
                      text: to(0.36, 0.045, h, 0.8),
                      quiet: to(0.52, 0.045, h, 0.8),
                      accent: made(({ c }) => ({ l: 0.57, c: Math.min(c, 0.13) })),
                      sign: made(({ c }) => ({ l: 0.68, c: Math.min(c, 0.115) })),
                      folder: made(({ c }) => ({ l: 0.8, c: Math.min(c, 0.1) })),
                  };
        },
        brings: { depth: "soft", lines: "none", marks: "fill", corners: "round", icons: "glass" },
        keeps: 0.6,
    },
    {
        id: "colors-turned",
        label: "Shifted hues",
        detail: "Each color goes round the wheel, up to the one opposite",
        way: (color, _goal, far) => changed(color, ({ h }) => ({ h: h + 180 * far })),
        dyes: () => ({
            window: turnedRound,
            sheet: turnedRound,
            panel: turnedRound,
            text: turnedRound,
            quiet: turnedRound,
            line: turnedRound,
            accent: turnedRound,
            sign: turnedRound,
        }),
        keeps: 0.6,
    },
    {
        id: "only-the-accent",
        label: "Only the accent",
        detail: "All is gray but what is selected or on",
        dyes: () => ({
            window: gray,
            sheet: gray,
            panel: gray,
            text: gray,
            quiet: gray,
            line: gray,
            accent: made(({ l, c, h }) => ({ c: c < COLORED ? c : Math.min(strongest(l, h), c * 1.2) })),
            sign: gray,
        }),
        brings: { glowFrom: "accent" },
        keeps: 0.4,
    },
    {
        id: "easier-to-read",
        label: "Easier to read",
        detail: "Strong letters on calm grounds, with more room between the lines",
        dyes: (isDark) =>
            isDark
                ? {
                      window: to(0.15, 0.008, 260, 0.75, 1),
                      sheet: to(0.185, 0.006, 260, 0.8, 1),
                      panel: to(0.235, 0.008, 260, 0.8, 1),
                      text: to(1, 0, 0),
                      quiet: to(0.88, 0.01, 260, 0.8, 1),
                      accent: made(({ l }) => ({ l: Math.max(l, 0.8) })),
                      sign: made(({ l }) => ({ l: Math.max(l, 0.76) })),
                      line: to(0.55, 0.005, 260),
                  }
                : {
                      window: to(0.955, 0.006, 260, 0.75, 1),
                      sheet: to(1, 0, 0, 0.9, 1),
                      panel: to(1, 0, 0, 0.9, 1),
                      text: to(0.13, 0.01, 260, 0.9, 1),
                      quiet: to(0.36, 0.012, 260, 0.8, 1),
                      accent: made(({ l }) => ({ l: Math.min(l, 0.46) })),
                      sign: made(({ l }) => ({ l: Math.min(l, 0.55) })),
                      line: to(0.6, 0.005, 260),
                  },
        brings: {
            weather: "none",
            film: "none",
            glowStrength: 0,
            seeThrough: 0,
            textWeight: "semibold",
            lines: "clear",
            density: "roomy",
        },
        keeps: 0.2,
    },
];
