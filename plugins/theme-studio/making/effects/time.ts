// The effects that put a theme in another season, or in another year.

import { changed, colorOf, lchOf, mixed, wayRound } from "../color.ts";
import { made, tinted, to } from "./dyes.ts";
import type { Dye, Recipe } from "./filter.ts";

/** Where each place on the wheel goes in autumn: green to olive and ocher, blue to teal, and violet to plum. */
const TURNING = [
    [0, 12],
    [30, 30],
    [60, 52],
    [95, 78],
    [145, 112],
    [190, 135],
    [260, 235],
    [300, 350],
    [360, 372],
] as const;

/** The place on the wheel that `h` has in autumn. */
function inAutumn(h: number): number {
    const at = Math.max(
        1,
        TURNING.findIndex(([end]) => h <= end),
    );
    const [before, after] = [TURNING[at - 1], TURNING[at]];
    return before[1] + wayRound(before[1], after[1]) * ((h - before[0]) / (after[0] - before[0]));
}

export const TIME: readonly Recipe[] = [
    {
        id: "autumn",
        label: "Autumn",
        detail: "Moss, ocher and rust, and leaves that fall",
        dyes: (isDark) => {
            const leaf = made(({ l, c, h }) => ({
                l: l * 0.7 + (isDark ? 0.2 : 0.16),
                c: Math.min(c * (h > 150 && h < 280 ? 0.5 : 0.85), 0.16),
                h: inAutumn(h),
            }));
            return isDark
                ? {
                      window: to(0.26, 0.05, 118),
                      foot: to(0.31, 0.085, 42),
                      sheet: to(0.21, 0.022, 62),
                      panel: to(0.26, 0.03, 60),
                      text: to(0.94, 0.03, 85),
                      quiet: to(0.77, 0.05, 78),
                      accent: leaf,
                      sign: leaf,
                      own: { weatherColor: "#e07a2c", patternColor: "#d98a3d", glow: "#e2662a to #d9a12e" },
                  }
                : {
                      window: to(0.9, 0.075, 112),
                      foot: to(0.84, 0.09, 58),
                      sheet: to(0.972, 0.018, 85),
                      panel: to(0.985, 0.013, 85),
                      text: to(0.29, 0.045, 45),
                      quiet: to(0.46, 0.055, 55),
                      accent: leaf,
                      sign: leaf,
                      own: { weatherColor: "#d9641c", patternColor: "#a8551c", glow: "#ef8a3c to #e8b84a" },
                  };
        },
        brings: {
            weather: "leaves",
            weatherStrength: 45,
            glowFrom: "own",
            glowShape: "horizon",
            glowStrength: 45,
            pattern: "leaves",
            patternStrength: 60,
            headFont: "Georgia",
        },
        keeps: 0.55,
    },
    {
        id: "first-snow",
        label: "First snow",
        detail: "White and pale blue, and flakes that fall",
        dyes: (isDark) =>
            isDark
                ? {
                      window: to(0.2, 0.035, 258),
                      foot: to(0.33, 0.035, 250),
                      sheet: to(0.235, 0.03, 256),
                      panel: to(0.285, 0.034, 255),
                      text: to(0.98, 0.006, 240),
                      quiet: to(0.82, 0.022, 245),
                      accent: tinted(235, 0.08, 0.35),
                      sign: tinted(235, 0.05, 0.42),
                      folder: to(0.85, 0.05, 236, 0.9),
                      own: { weatherColor: "#ffffff", glow: "#dcecff" },
                  }
                : {
                      window: to(0.93, 0.02, 240),
                      foot: to(0.985, 0.004, 240),
                      sheet: to(0.99, 0.003, 240),
                      panel: to(1, 0, 0),
                      text: to(0.3, 0.035, 250),
                      quiet: to(0.49, 0.035, 248),
                      accent: tinted(245, 0.1, 0.35),
                      sign: tinted(240, 0.08, 0.42),
                      folder: to(0.82, 0.07, 236, 0.9),
                      own: { weatherColor: "#9fc0dd", glow: "#ffffff" },
                  },
        brings: {
            weather: "snow",
            weatherStrength: 65,
            scene: "peaks",
            sceneStrength: 60,
            glowFrom: "own",
            glowShape: "horizon",
            glowStrength: 45,
            lines: "none",
            corners: "round",
            icons: "glass",
        },
        keeps: 0.55,
    },
    {
        id: "sepia",
        label: "Sepia",
        detail: "An old photograph, all in brown",
        dyes: (isDark) => {
            const brown =
                (c: number): Dye =>
                (color) => {
                    const { l, h } = lchOf(color);
                    return colorOf({
                        l: isDark ? 0.55 + l * 0.32 : 0.24 + l * 0.42,
                        c,
                        h: 62 + wayRound(62, h) * 0.06,
                    });
                };
            return isDark
                ? {
                      window: to(0.265, 0.03, 66, 0.95),
                      sheet: to(0.29, 0.03, 70, 0.95),
                      panel: to(0.335, 0.034, 70, 0.95),
                      text: to(0.91, 0.045, 82, 0.95),
                      quiet: to(0.74, 0.05, 74, 0.95),
                      accent: brown(0.095),
                      sign: brown(0.065),
                  }
                : {
                      window: to(0.89, 0.045, 80, 0.95),
                      sheet: to(0.94, 0.036, 84, 0.95),
                      panel: to(0.96, 0.028, 84, 0.95),
                      text: to(0.29, 0.045, 52, 0.95),
                      quiet: to(0.45, 0.055, 58, 0.95),
                      accent: brown(0.1),
                      sign: brown(0.07),
                  };
        },
        brings: {
            film: "vignette",
            glowStrength: 0,
            weather: "none",
            headFont: "Georgia",
            tiles: "polaroid",
            icons: "flat",
        },
        keeps: 0.4,
    },
    {
        id: "faded-photo",
        label: "Faded photo",
        detail: "A print from the seventies that hung in the sun",
        dyes: (isDark) => {
            const washed: Dye = (color) => {
                const sunned = mixed(color, colorOf({ l: lchOf(color).l, c: 0.05, h: 60 }), 0.25);
                return changed(sunned, ({ l, c }) => ({ l: l * 0.6 + (isDark ? 0.3 : 0.25), c: c * 0.55 }));
            };
            return isDark
                ? {
                      window: to(0.3, 0.032, 195),
                      foot: to(0.34, 0.03, 30),
                      at: 135,
                      sheet: to(0.325, 0.022, 195),
                      panel: to(0.365, 0.024, 192),
                      text: to(0.91, 0.032, 85),
                      quiet: to(0.78, 0.035, 75),
                      accent: washed,
                      sign: washed,
                  }
                : {
                      window: to(0.89, 0.04, 70),
                      foot: to(0.88, 0.035, 20),
                      at: 135,
                      sheet: to(0.95, 0.024, 80),
                      panel: to(0.965, 0.018, 80),
                      text: to(0.37, 0.035, 200),
                      quiet: to(0.51, 0.03, 205),
                      accent: washed,
                      sign: washed,
                  };
        },
        brings: { film: "grain", glowStrength: 20, depth: "soft", corners: "slight", tiles: "polaroid", icons: "flat" },
        keeps: 0.5,
    },
    {
        id: "noir",
        label: "Noir",
        detail: "Black and white with hard light, and rain",
        dyes: (isDark) => {
            const gray: Dye = (color, key) =>
                key === "red"
                    ? colorOf({ l: isDark ? 0.62 : 0.48, c: 0.2, h: 25 })
                    : changed(color, ({ l }) => ({ l: isDark ? 0.5 + l * 0.45 : l * 0.75, c: 0 }));
            return isDark
                ? {
                      window: to(0.28, 0, 0, 0.97),
                      foot: to(0.09, 0, 0, 0.97),
                      at: 115,
                      sheet: to(0.15, 0, 0, 0.97),
                      panel: to(0.21, 0, 0, 0.97),
                      text: to(0.99, 0, 0, 1),
                      quiet: to(0.75, 0, 0, 1),
                      accent: to(0.97, 0, 0, 1),
                      sign: gray,
                      line: to(0.45, 0, 0, 1),
                      own: { weatherColor: "#ffffff", glow: "#ffffff" },
                  }
                : {
                      window: to(0.95, 0, 0, 0.97),
                      foot: to(0.76, 0, 0, 0.97),
                      at: 115,
                      sheet: to(0.985, 0, 0, 0.97),
                      panel: to(1, 0, 0, 0.97),
                      text: to(0.08, 0, 0, 1),
                      quiet: to(0.4, 0, 0, 1),
                      accent: to(0.12, 0, 0, 1),
                      sign: gray,
                      line: to(0.6, 0, 0, 1),
                      own: { weatherColor: "#444444", glow: "#ffffff" },
                  };
        },
        brings: {
            film: "vignette",
            weather: "rain",
            weatherStrength: 45,
            glowFrom: "own",
            glowShape: "corner",
            glowStrength: 60,
            headFont: "Times New Roman",
            marks: "solid",
            depth: "deep",
        },
        keeps: 0.35,
    },
];
