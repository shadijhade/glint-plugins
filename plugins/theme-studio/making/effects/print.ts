// The effects that put a theme on paper or on a board: printed, or drawn by hand.

import { changed, colorOf, lchOf, middle, mixed } from "../color.ts";
import { awayFrom, made, nearest, only, to } from "./dyes.ts";
import type { Dye, Recipe } from "./filter.ts";

/** The inks of a stencil printer: blue, pink, red, orange, yellow, green, teal and violet. */
const INKS = ["#0078bf", "#ff48b0", "#ff5c4d", "#ff7a2f", "#f5c400", "#00a95c", "#00838a", "#765ba7"];

/** The strong color of a poster, for a theme whose accent is gray. */
const RED = 28;

export const PRINT: readonly Recipe[] = [
    {
        id: "newsprint",
        label: "Newsprint",
        detail: "Black ink on cheap gray paper, under a headline",
        dyes: (isDark) =>
            isDark
                ? {
                      window: to(0.2, 0.007, 85, 0.94),
                      sheet: to(0.228, 0.008, 85, 0.94),
                      panel: to(0.27, 0.008, 85, 0.94),
                      text: to(0.91, 0.014, 90, 0.95),
                      quiet: to(0.74, 0.014, 88, 0.92),
                      accent: made(({ l, c }) => ({ l: l * 0.6 + 0.29, c: c * 0.75 })),
                      sign: made(({ l, c }) => ({ l: l * 0.5 + 0.4, c: Math.min(c * 0.15, 0.018) })),
                      line: to(0.55, 0.01, 85),
                  }
                : {
                      window: to(0.9, 0.014, 92, 0.94),
                      sheet: to(0.935, 0.013, 92, 0.94),
                      panel: to(0.955, 0.011, 92, 0.94),
                      text: to(0.18, 0.006, 60, 0.95),
                      quiet: to(0.4, 0.008, 70, 0.92),
                      accent: made(({ l, c }) => ({ l: l * 0.5 + 0.22, c: c * 0.8 })),
                      sign: made(({ l, c }) => ({ l: l * 0.5 + 0.18, c: Math.min(c * 0.15, 0.018) })),
                      line: to(0.5, 0.008, 80),
                  },
        brings: {
            film: "grain",
            glowStrength: 0,
            pattern: "dots",
            patternStrength: 30,
            weather: "none",
            headFont: "Times New Roman",
            headWeight: "heavy",
            lines: "clear",
            rows: "ruled",
            depth: "none",
            corners: "square",
            marks: "line",
            strokes: "thin",
            font: "Georgia",
        },
        keeps: 0.35,
    },
    {
        id: "two-inks",
        label: "Two inks",
        detail: "Two flat colors on rough paper, and a third where they meet",
        dyes: (isDark, seen) => {
            const first = nearest(middle(seen.accent), INKS);
            const { h } = lchOf(first);
            const second = nearest(
                seen.folder,
                INKS.filter((ink) => awayFrom(ink, h) > 70),
            );
            const both = changed(mixed(first, second, 0.5), ({ l }) => ({ l: l * 0.75 }));
            const inked: Dye = (color) => nearest(color, [first, second, both]);
            const inks = { accent: only(first), folder: only(second), sign: inked, own: { patternColor: second } };
            return isDark
                ? {
                      window: to(0.2, 0.02, h, 0.94),
                      sheet: to(0.225, 0.02, h, 0.94),
                      panel: to(0.265, 0.022, h, 0.94),
                      text: to(0.95, 0.015, 90, 0.95),
                      quiet: to(0.78, 0.03, h, 0.95),
                      ...inks,
                  }
                : {
                      window: to(0.94, 0.018, 92, 0.94),
                      sheet: to(0.965, 0.014, 92, 0.94),
                      panel: to(0.98, 0.01, 92, 0.94),
                      text: only(colorOf({ l: 0.3, c: 0.1, h })),
                      quiet: only(colorOf({ l: 0.46, c: 0.1, h })),
                      ...inks,
                  };
        },
        brings: {
            film: "grain",
            glowStrength: 0,
            pattern: "dots",
            patternStrength: 90,
            weather: "none",
            tones: "kinds",
            marks: "solid",
            headWeight: "heavy",
            lines: "none",
            depth: "hard",
            icons: "flat",
        },
        keeps: 0.35,
    },
    {
        id: "swiss-poster",
        label: "Swiss poster",
        detail: "Much space, one strong color and a very large name",
        dyes: (isDark) =>
            isDark
                ? {
                      window: to(0.16, 0, 0, 0.95),
                      sheet: to(0.16, 0, 0, 0.95),
                      panel: to(0.22, 0, 0, 0.95),
                      text: to(0.98, 0, 0, 0.95),
                      quiet: to(0.76, 0, 0, 0.95),
                      accent: made(({ c, h }) => ({ l: 0.68, c: 0.24, h: c < 0.03 ? RED : h })),
                      sign: made(({ l, c }) => ({ l: l * 0.5 + 0.42, c: Math.min(c * 0.12, 0.015) })),
                      folder: only("#ffffff"),
                      line: to(0.9, 0, 0),
                  }
                : {
                      window: to(0.985, 0, 0, 0.95),
                      sheet: to(0.985, 0, 0, 0.95),
                      panel: to(1, 0, 0, 0.95),
                      text: to(0.14, 0, 0, 0.95),
                      quiet: to(0.42, 0, 0, 0.95),
                      accent: made(({ c, h }) => ({ l: 0.58, c: 0.25, h: c < 0.03 ? RED : h })),
                      sign: made(({ l, c }) => ({ l: l * 0.5 + 0.12, c: Math.min(c * 0.12, 0.015) })),
                      folder: only("#0a0a0a"),
                      line: to(0.14, 0, 0),
                  },
        brings: {
            film: "none",
            weather: "none",
            pattern: "none",
            glowStrength: 0,
            seeThrough: 0,
            depth: "none",
            corners: "square",
            marks: "solid",
            lines: "bold",
            rows: "ruled",
            headFont: "Arial",
            headWeight: "heavy",
            headCover: "block",
            headAlign: "start",
            headBand: false,
            headChips: false,
            headPicture: false,
            head: "poster",
            icons: "flat",
            font: "Arial",
        },
        keeps: 0.2,
    },
    {
        id: "blueprint",
        label: "Blueprint",
        detail: "Thin lines on squared paper, in blue and white",
        dyes: (isDark) =>
            isDark
                ? {
                      window: to(0.33, 0.1, 253, 0.92),
                      sheet: to(0.345, 0.1, 253, 0.92),
                      panel: to(0.29, 0.09, 253, 0.92),
                      text: to(0.965, 0.015, 245, 0.95),
                      quiet: to(0.83, 0.05, 248, 0.92),
                      accent: made(({ c }) => ({ l: 0.84, c: Math.min(c, 0.12) })),
                      sign: to(0.88, 0.045, 248, 0.75),
                      line: to(0.7, 0.08, 250),
                      own: { patternColor: "#a9cdf2" },
                  }
                : {
                      window: to(0.95, 0.014, 240, 0.92),
                      sheet: to(0.975, 0.008, 240, 0.92),
                      panel: to(0.99, 0.005, 240, 0.92),
                      text: to(0.36, 0.115, 258, 0.95),
                      quiet: to(0.5, 0.09, 256, 0.92),
                      accent: made(({ c }) => ({ l: 0.52, c: Math.max(c, 0.12) })),
                      sign: to(0.48, 0.12, 256, 0.75),
                      line: to(0.75, 0.07, 252),
                      own: { patternColor: "#3f78c4" },
                  },
        brings: {
            pattern: "grid",
            patternStrength: 75,
            glowStrength: 0,
            film: "none",
            weather: "none",
            lines: "clear",
            depth: "none",
            rows: "ruled",
            headFont: "Bahnschrift",
            headCase: "upper",
            corners: "square",
            marks: "outline",
            strokes: "thin",
            address: "line",
            icons: "line",
            font: "Bahnschrift",
        },
        keeps: 0.3,
    },
    {
        id: "chalkboard",
        label: "Chalkboard",
        detail: "Colored chalk on a green board",
        dyes: (isDark) =>
            isDark
                ? {
                      window: to(0.285, 0.035, 165, 0.94),
                      sheet: to(0.31, 0.034, 166, 0.94),
                      panel: to(0.35, 0.034, 166, 0.94),
                      text: to(0.94, 0.012, 100, 0.95),
                      quiet: to(0.79, 0.02, 140, 0.95),
                      accent: made(({ c }) => ({ l: 0.86, c: Math.min(0.11, c) })),
                      sign: made(({ c }) => ({ l: 0.86, c: Math.min(0.09, c) })),
                      line: to(0.62, 0.02, 160),
                      own: { patternColor: "#dfe8df" },
                  }
                : {
                      window: to(0.86, 0.022, 160, 0.94),
                      sheet: to(0.935, 0.012, 150, 0.94),
                      panel: to(0.955, 0.01, 150, 0.94),
                      text: to(0.32, 0.03, 165, 0.95),
                      quiet: to(0.47, 0.028, 165, 0.95),
                      accent: made(({ c }) => ({ l: 0.52, c: Math.min(0.13, c) })),
                      sign: made(({ c }) => ({ l: 0.6, c: Math.min(0.13, c) })),
                      line: to(0.6, 0.02, 160),
                      own: { patternColor: "#4d6a5c" },
                  },
        brings: {
            film: "grain",
            pattern: "hatch",
            patternStrength: 70,
            glowStrength: 0,
            weather: "none",
            headFont: "Segoe Print",
            lines: "clear",
            depth: "none",
            marks: "outline",
            strokes: "thick",
            corners: "slight",
            icons: "sketch",
        },
        keeps: 0.35,
    },
];
