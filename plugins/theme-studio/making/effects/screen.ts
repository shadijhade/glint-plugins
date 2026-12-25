// The effects that show a theme on another screen: an old one, one of paper, one of glowing tubes.

import { colorOf, lchOf, middle, strongest, wayRound } from "../color.ts";
import { awayFrom, made, nearest, only, to } from "./dyes.ts";
import type { Dye, Recipe } from "./filter.ts";

/** The colors of a screen that had only a few: those for a light ground, and those for a dark one. */
const FEW = {
    onLight: ["#800000", "#c04000", "#a08000", "#008000", "#008080", "#000080", "#800080", "#c00060"],
    onDark: ["#ff5555", "#ff9933", "#ffff55", "#55ff55", "#55ffff", "#8080ff", "#ff55ff", "#ff5599"],
};

/** The colors of the small pictures of Windows 11, for a light ground and for a dark one. */
const FLUENT = {
    onLight: ["#c42b1c", "#ca5010", "#9d5d00", "#0f7b0f", "#038387", "#0078d4", "#744da9", "#bf0077"],
    onDark: ["#ff99a4", "#ffa365", "#fce100", "#6ccb5f", "#4cc9cc", "#4cc2ff", "#b9a0ff", "#f08bcb"],
};

/** From cold to hot: how light, how strong, and where on the wheel. */
const HEAT = [
    [0, 0.02, 275],
    [0.2, 0.09, 288],
    [0.35, 0.15, 305],
    [0.5, 0.19, 350],
    [0.62, 0.21, 28],
    [0.74, 0.18, 55],
    [0.86, 0.16, 85],
    [1, 0.05, 105],
] as const;

/** The color of what is so hot, from 0 to 1. */
function heat(l: number): string {
    const at = Math.max(
        1,
        HEAT.findIndex(([end]) => l <= end),
    );
    const [colder, hotter] = [HEAT[at - 1], HEAT[at]];
    const part = (l - colder[0]) / (hotter[0] - colder[0]);
    return colorOf({
        l,
        c: colder[1] + (hotter[1] - colder[1]) * part,
        h: colder[2] + wayRound(colder[2], hotter[2]) * part,
    });
}

/** The strongest color at the place `h` on the wheel that is neither darker nor lighter than this. */
function tube(h: number, darkest: number, lightest: number): string {
    const lights = [0, 0.2, 0.4, 0.6, 0.8, 1].map((part) => darkest + (lightest - darkest) * part);
    const strengths = lights.map((l) => strongest(l, h));
    const c = Math.max(...strengths);
    return colorOf({ l: lights[strengths.indexOf(c)], c, h });
}

/** The color of a glow from the place `h` on the wheel to another. */
const from = (h: number, l: number, c: number, other: number) =>
    `${colorOf({ l, c, h })} to ${colorOf({ l: l + 0.05, c: c * 0.72, h: other })}`;

export const SCREEN: readonly Recipe[] = [
    {
        id: "neon",
        label: "Neon",
        detail: "Glowing tubes, and the light that they throw",
        dyes: (isDark, seen) => {
            const { c, h: own } = lchOf(middle(seen.accent));
            const h = c < 0.03 ? 340 : own;
            const other = h + (wayRound(h, 200) > 0 ? 130 : -130);
            const lit: Dye = (color) => {
                const { c, h: its } = lchOf(color);
                return isDark ? tube(c < 0.03 ? h : its, 0.68, 0.9) : tube(c < 0.03 ? h : its, 0.52, 0.64);
            };
            return isDark
                ? {
                      window: to(0.2, 0.07, h, 0.92),
                      foot: to(0.17, 0.06, other, 0.92),
                      at: 145,
                      sheet: to(0.145, 0.03, 290, 0.92),
                      panel: to(0.19, 0.04, 290, 0.92),
                      text: to(0.97, 0.018, 300, 0.95),
                      quiet: to(0.8, 0.06, 295, 0.92),
                      accent: lit,
                      sign: lit,
                      line: only(colorOf({ l: 0.42, c: 0.14, h })),
                      own: { glow: from(h, 0.68, 0.27, other) },
                  }
                : {
                      window: to(0.93, 0.04, h, 0.92),
                      foot: to(0.94, 0.035, other, 0.92),
                      at: 145,
                      sheet: to(0.985, 0.006, 300, 0.92),
                      panel: to(1, 0, 0, 0.92),
                      text: to(0.25, 0.08, 292, 0.95),
                      quiet: to(0.45, 0.09, 292, 0.92),
                      accent: lit,
                      sign: lit,
                      line: only(colorOf({ l: 0.85, c: 0.08, h })),
                      own: { glow: from(h, 0.72, 0.24, other) },
                  };
        },
        brings: {
            glowFrom: "own",
            glowShape: "corners",
            glowStrength: 85,
            film: "none",
            tones: "kinds",
            lines: "clear",
            marks: "outline",
            depth: "deep",
            corners: "round",
            icons: "neon",
        },
        keeps: 0.45,
    },
    {
        id: "old-terminal",
        label: "Old terminal",
        detail: "One glowing color, line by line",
        dyes: (isDark, seen) => {
            const accent = middle(seen.accent);
            const h = lchOf(accent).c > 0.03 && awayFrom(accent, 50) < 45 ? 72 : 148;
            const one: Dye = (color) => {
                const { l } = lchOf(color);
                return colorOf(isDark ? { l: 0.62 + l * 0.28, c: 0.17, h } : { l: 0.3 + l * 0.32, c: 0.11, h });
            };
            const lamp = colorOf(isDark ? { l: 0.5, c: 0.12, h } : { l: 0.8, c: 0.1, h });
            const own = { glow: lamp, weatherColor: lamp };
            return isDark
                ? {
                      window: to(0.115, 0.03, h, 0.96),
                      sheet: to(0.14, 0.032, h, 0.96),
                      panel: to(0.185, 0.04, h, 0.96),
                      text: to(0.89, 0.17, h, 0.96),
                      quiet: to(0.7, 0.14, h, 0.96),
                      accent: only(colorOf({ l: 0.84, c: 0.2, h })),
                      sign: one,
                      line: only(colorOf({ l: 0.42, c: 0.09, h })),
                      own,
                  }
                : {
                      window: to(0.91, 0.035, h, 0.96),
                      sheet: to(0.95, 0.025, h, 0.96),
                      panel: to(0.97, 0.018, h, 0.96),
                      text: to(0.32, 0.085, h, 0.96),
                      quiet: to(0.47, 0.09, h, 0.96),
                      accent: only(colorOf({ l: 0.45, c: 0.12, h })),
                      sign: one,
                      line: only(colorOf({ l: 0.68, c: 0.08, h })),
                      own,
                  };
        },
        brings: {
            film: "scan",
            glowFrom: "own",
            glowShape: "lamp",
            glowStrength: 60,
            weather: "code",
            weatherStrength: 14,
            headFont: "Consolas",
            codeFont: "Consolas",
            lines: "clear",
            depth: "none",
            marks: "solid",
            corners: "square",
            strokes: "sharp",
            font: "Consolas",
            icons: "pixel",
            density: "compact",
            motion: "quick",
        },
        keeps: 0.4,
    },
    {
        id: "nineties",
        label: "1995",
        detail: "Gray with a blue title bar, and every pixel is seen",
        dyes: (isDark) => {
            const one: Dye = (color) => {
                return lchOf(color).c < 0.03 ? "#808080" : nearest(color, isDark ? FEW.onDark : FEW.onLight);
            };
            const title = "#000080 to #0f78c0 at 90";
            return isDark
                ? {
                      window: to(0.355, 0.065, 195, 0.95),
                      sheet: to(0.19, 0, 0, 0.95),
                      panel: to(0.33, 0, 0, 0.95),
                      text: only("#ffffff"),
                      quiet: to(0.82, 0, 0, 0.95),
                      accent: one,
                      sign: one,
                      folder: only("#ffd23e"),
                      line: to(0.75, 0, 0),
                      own: { title },
                  }
                : {
                      window: to(0.815, 0.003, 250, 0.95),
                      sheet: to(1, 0, 0, 0.95),
                      panel: to(0.83, 0.003, 250, 0.95),
                      text: only("#000000"),
                      quiet: to(0.38, 0, 0, 0.95),
                      accent: one,
                      sign: one,
                      folder: only("#f2b900"),
                      line: to(0.5, 0, 0),
                      own: { title },
                  };
        },
        brings: {
            film: "none",
            weather: "none",
            pattern: "none",
            glowStrength: 0,
            seeThrough: 0,
            buttons: "windows",
            depth: "hard",
            lines: "clear",
            corners: "square",
            marks: "solid",
            address: "box",
            headFont: "Tahoma",
            strokes: "sharp",
            font: "Tahoma",
            icons: "pixel",
            density: "compact",
            motion: "quick",
        },
        keeps: 0.25,
    },
    {
        id: "windows-11",
        label: "Windows 11",
        detail: "Quiet grays, fine signs, and the tabs in the title bar",
        dyes: (isDark) => {
            const kept: Dye = (color) => color;
            const sign: Dye = (color) => {
                return lchOf(color).c < 0.03 ? color : nearest(color, isDark ? FLUENT.onDark : FLUENT.onLight);
            };
            return isDark
                ? {
                      window: only("#202020"),
                      sheet: only("#282828"),
                      panel: only("#2c2c2c"),
                      text: only("#ffffff"),
                      quiet: only("#cecece"),
                      accent: kept,
                      sign,
                      folder: only("#fbbf33"),
                      line: only("#3a3a3a"),
                      own: { selection: "#404040", toolbar: "#282828" },
                  }
                : {
                      window: only("#f3f3f3"),
                      sheet: only("#f9f9f9"),
                      panel: only("#fcfcfc"),
                      text: only("#1a1a1a"),
                      quiet: only("#5f5f5f"),
                      accent: kept,
                      sign,
                      folder: only("#fbbf33"),
                      line: only("#e5e5e5"),
                      own: { selection: "#e9e9e9", toolbar: "#f9f9f9" },
                  };
        },
        brings: {
            film: "none",
            weather: "none",
            pattern: "none",
            glowStrength: 0,
            seeThrough: 0,
            desktop: 100,
            lines: "soft",
            depth: "soft",
            corners: "slight",
            cornerPanels: "soft",
            cornerTabs: "soft",
            buttons: "windows",
            marks: "line",
            tabMarks: "fill",
            strokes: "windows",
            rows: "plain",
            address: "box",
            font: "Segoe UI Variable Text",
            headFont: "Segoe UI Variable Display",
            headCover: "none",
            tones: "kinds",
            icons: "glint",
            sheet: "joined",
            barFill: "panel",
            barShape: "strip",
            barAlign: "start",
            bar: "top",
            tabs: "title",
        },
        keeps: 0,
    },
    {
        id: "paper-screen",
        label: "Paper screen",
        detail: "Shades of gray that need no light, as on an e-reader",
        dyes: (isDark) => {
            const step = made(({ l }) => ({ l: Math.round((isDark ? 0.62 + l * 0.3 : l * 0.62) * 10) / 10, c: 0 }));
            return isDark
                ? {
                      window: to(0.25, 0.002, 90, 0.97),
                      sheet: to(0.27, 0.002, 90, 0.97),
                      panel: to(0.31, 0.002, 90, 0.97),
                      text: to(0.9, 0.003, 90, 0.98),
                      quiet: to(0.76, 0.003, 90, 0.98),
                      accent: to(0.96, 0, 0, 1),
                      sign: step,
                      line: to(0.5, 0, 0, 1),
                  }
                : {
                      window: to(0.885, 0.004, 100, 0.97),
                      sheet: to(0.91, 0.004, 100, 0.97),
                      panel: to(0.93, 0.004, 100, 0.97),
                      text: to(0.22, 0.002, 90, 0.98),
                      quiet: to(0.42, 0.003, 90, 0.98),
                      accent: to(0.28, 0, 0, 1),
                      sign: step,
                      line: to(0.62, 0, 0, 1),
                  };
        },
        brings: {
            film: "none",
            weather: "none",
            pattern: "none",
            glowStrength: 0,
            lines: "clear",
            depth: "none",
            headFont: "Georgia",
            marks: "outline",
            strokes: "regular",
            icons: "line",
            font: "Georgia",
            motion: "quick",
        },
        keeps: 0.3,
    },
    {
        id: "heat-map",
        label: "Heat map",
        detail: "What is dark is cold and violet, and what is light is hot and yellow",
        dyes: (isDark) => {
            const between =
                (least: number, most: number): Dye =>
                (color) =>
                    heat(least + lchOf(color).l * (most - least));
            // Files are told apart by how hot they are, from red round the wheel to pink.
            const sign: Dye = (color) => heat((isDark ? 0.55 : 0.35) + (((lchOf(color).h + 90) % 360) / 360) * 0.33);
            return isDark
                ? {
                      window: only(heat(0.17)),
                      foot: only(heat(0.32)),
                      sheet: only(heat(0.22)),
                      panel: only(heat(0.29)),
                      text: only(heat(0.95)),
                      quiet: only(heat(0.8)),
                      accent: between(0.62, 0.78),
                      sign,
                      line: only(heat(0.45)),
                      own: { glow: `${heat(0.62)} to ${heat(0.42)}` },
                  }
                : {
                      window: only(heat(0.94)),
                      foot: only(heat(0.87)),
                      sheet: only(heat(0.975)),
                      panel: only(heat(0.985)),
                      text: only(heat(0.27)),
                      quiet: only(heat(0.43)),
                      accent: between(0.45, 0.6),
                      sign,
                      line: only(heat(0.8)),
                      own: { glow: `${heat(0.76)} to ${heat(0.66)}` },
                  };
        },
        brings: { film: "none", glowFrom: "own", glowShape: "horizon", glowStrength: 65, icons: "flat" },
        keeps: 0.4,
    },
    {
        id: "vapor",
        label: "Vapor",
        detail: "Pink, mint and a sun that sets over a grid",
        dyes: (isDark) => {
            const five = isDark
                ? ["#ff71ce", "#ff9e7a", "#fffb96", "#05ffa1", "#01cdfe", "#b967ff"]
                : ["#ff3fa8", "#ff7a5c", "#d9a400", "#00b98a", "#00a3d6", "#9a4dff"];
            const sign: Dye = (color) => nearest(color, five);
            return isDark
                ? {
                      window: to(0.24, 0.12, 295, 0.92),
                      foot: to(0.38, 0.16, 345, 0.92),
                      sheet: to(0.235, 0.09, 297, 0.9),
                      panel: to(0.3, 0.11, 300, 0.9),
                      text: to(0.96, 0.03, 320, 0.92),
                      quiet: to(0.82, 0.08, 310, 0.9),
                      accent: to(0.77, 0.2, 345, 0.75),
                      sign,
                      folder: only("#01cdfe"),
                      own: { glow: "#ff71ce to #01cdfe" },
                  }
                : {
                      window: to(0.88, 0.085, 325, 0.92),
                      foot: to(0.91, 0.075, 205, 0.92),
                      sheet: to(0.975, 0.016, 320, 0.9),
                      panel: to(0.99, 0.008, 320, 0.9),
                      text: to(0.32, 0.14, 300, 0.92),
                      quiet: to(0.48, 0.13, 305, 0.9),
                      accent: to(0.57, 0.24, 345, 0.75),
                      sign,
                      folder: only("#ff71ce"),
                      own: { glow: "#ff71ce to #01cdfe" },
                  };
        },
        brings: {
            film: "scan",
            glowFrom: "own",
            glowShape: "corners",
            glowStrength: 70,
            scene: "sunset",
            sceneStrength: 85,
            headFont: "Bahnschrift",
            headCase: "upper",
            corners: "slight",
            icons: "glass",
        },
        keeps: 0.45,
    },
];
