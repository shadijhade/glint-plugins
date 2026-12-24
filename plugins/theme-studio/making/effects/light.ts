// The effects that put a theme in another light: another hour, another air, another lamp.

import { made, tinted, to } from "./dyes.ts";
import type { Recipe } from "./filter.ts";

export const LIGHT: readonly Recipe[] = [
    {
        id: "at-dusk",
        label: "At dusk",
        detail: "The sun is down, and the sky goes from violet to rose",
        dyes: (isDark) =>
            isDark
                ? {
                      window: to(0.23, 0.075, 288),
                      foot: to(0.36, 0.105, 18),
                      sheet: to(0.235, 0.045, 300, 0.82),
                      panel: to(0.285, 0.05, 308, 0.82),
                      text: to(0.95, 0.025, 50),
                      quiet: to(0.78, 0.045, 340),
                      accent: to(0.79, 0.14, 45, 0.5),
                      sign: tinted(345, 0.11, 0.24),
                      folder: tinted(45, 0.14, 0.35),
                      own: { glow: "#ff8152 to #b8429c" },
                  }
                : {
                      window: to(0.855, 0.065, 298),
                      foot: to(0.9, 0.08, 50),
                      sheet: to(0.968, 0.014, 340),
                      panel: to(0.985, 0.01, 340),
                      text: to(0.29, 0.075, 312),
                      quiet: to(0.46, 0.07, 325),
                      accent: to(0.55, 0.19, 22, 0.5),
                      sign: tinted(350, 0.13, 0.22),
                      folder: tinted(35, 0.15, 0.3),
                      own: { glow: "#ff9460 to #c65ad0" },
                  },
        brings: { glowFrom: "own", glowShape: "horizon", glowStrength: 75 },
        keeps: 0.55,
    },
    {
        id: "golden-hour",
        label: "Golden hour",
        detail: "Low, warm sun and long shadows",
        dyes: (isDark) =>
            isDark
                ? {
                      window: to(0.4, 0.095, 72),
                      foot: to(0.22, 0.045, 48),
                      at: 155,
                      sheet: to(0.25, 0.038, 66, 0.82),
                      panel: to(0.3, 0.046, 68, 0.82),
                      text: to(0.955, 0.035, 88),
                      quiet: to(0.79, 0.055, 80),
                      accent: to(0.83, 0.15, 78, 0.55),
                      sign: tinted(72, 0.13, 0.3),
                      folder: tinted(75, 0.15, 0.4),
                      own: { glow: "#ffc44d to #ff8a3d" },
                  }
                : {
                      window: to(0.935, 0.095, 90),
                      foot: to(0.89, 0.085, 62),
                      at: 155,
                      sheet: to(0.982, 0.024, 90),
                      panel: to(0.99, 0.016, 90),
                      text: to(0.29, 0.05, 55),
                      quiet: to(0.48, 0.06, 62),
                      accent: to(0.58, 0.15, 58, 0.5),
                      sign: tinted(68, 0.15, 0.28),
                      folder: tinted(75, 0.16, 0.35),
                      own: { glow: "#ffb52e to #ff7a3a" },
                  },
        brings: { glowFrom: "own", glowShape: "corner", glowStrength: 90, depth: "deep" },
        keeps: 0.6,
    },
    {
        id: "midnight",
        label: "Midnight",
        detail: "Deep blue with stars, and only the moon is up",
        dyes: (isDark) =>
            isDark
                ? {
                      window: to(0.125, 0.05, 268),
                      foot: to(0.225, 0.085, 278),
                      sheet: to(0.165, 0.048, 270),
                      panel: to(0.215, 0.058, 272),
                      text: to(0.93, 0.022, 255),
                      quiet: to(0.73, 0.045, 262),
                      accent: to(0.8, 0.1, 255, 0.4),
                      sign: tinted(262, 0.11, 0.38),
                      folder: tinted(262, 0.1, 0.18),
                      own: { glow: "#9fb8ff to #4a4fc0", patternColor: "#dfe8ff", weatherColor: "#dfe8ff" },
                  }
                : {
                      window: to(0.79, 0.075, 270),
                      foot: to(0.88, 0.05, 290),
                      sheet: to(0.935, 0.022, 272),
                      panel: to(0.96, 0.015, 272),
                      text: to(0.23, 0.09, 272),
                      quiet: to(0.4, 0.08, 272),
                      accent: to(0.42, 0.17, 272, 0.5),
                      sign: tinted(268, 0.14, 0.35),
                      folder: tinted(268, 0.13, 0.35),
                      own: { glow: "#ffffff to #8f9cf0", patternColor: "#3d4a9c", weatherColor: "#ffffff" },
                  },
        brings: {
            glowFrom: "own",
            glowShape: "corner",
            glowStrength: 45,
            pattern: "stars",
            patternStrength: 55,
            weather: "stars",
            weatherStrength: 30,
        },
        keeps: 0.5,
    },
    {
        id: "by-candlelight",
        label: "By candlelight",
        detail: "One flame in a dark room",
        dyes: (isDark) =>
            isDark
                ? {
                      window: to(0.13, 0.025, 42),
                      foot: to(0.25, 0.065, 52),
                      sheet: to(0.175, 0.03, 50),
                      panel: to(0.225, 0.04, 52),
                      text: to(0.9, 0.065, 82),
                      quiet: to(0.72, 0.075, 70),
                      accent: to(0.79, 0.15, 65, 0.6),
                      sign: tinted(60, 0.13, 0.5),
                      folder: tinted(62, 0.14, 0.5),
                      own: { glow: "#ff9a3c to #c4481c", weatherColor: "#ffb35c" },
                  }
                : {
                      window: to(0.8, 0.09, 66),
                      foot: to(0.87, 0.1, 74),
                      sheet: to(0.925, 0.055, 82),
                      panel: to(0.95, 0.045, 84),
                      text: to(0.26, 0.055, 45),
                      quiet: to(0.41, 0.07, 52),
                      accent: to(0.45, 0.13, 42, 0.55),
                      sign: tinted(52, 0.13, 0.42),
                      folder: tinted(60, 0.14, 0.45),
                      own: { glow: "#ffa23d to #d9581c", weatherColor: "#d9681c" },
                  },
        brings: {
            film: "vignette",
            glowFrom: "own",
            glowShape: "horizon",
            glowStrength: 80,
            weather: "embers",
            weatherStrength: 15,
            headFont: "Palatino Linotype",
        },
        keeps: 0.45,
    },
    {
        id: "in-fog",
        label: "In fog",
        detail: "Everything is paler the further away it is",
        dyes: (isDark) =>
            isDark
                ? {
                      window: to(0.37, 0.012, 232),
                      foot: to(0.295, 0.012, 240),
                      sheet: to(0.31, 0.011, 236),
                      panel: to(0.35, 0.012, 236),
                      text: to(0.88, 0.008, 230),
                      quiet: to(0.74, 0.012, 232),
                      accent: made(({ l, c }) => ({ l: l * 0.4 + 0.48, c: c * 0.45 })),
                      sign: made(({ l, c }) => ({ l: l * 0.4 + 0.43, c: Math.min(c * 0.28, 0.024) })),
                      own: { glow: "#dfe6ea to #aab6bd" },
                  }
                : {
                      window: to(0.875, 0.009, 228),
                      foot: to(0.95, 0.005, 228),
                      sheet: to(0.935, 0.006, 228),
                      panel: to(0.955, 0.005, 228),
                      text: to(0.4, 0.015, 240),
                      quiet: to(0.51, 0.013, 240),
                      accent: made(({ l, c }) => ({ l: l * 0.4 + 0.32, c: c * 0.45 })),
                      sign: made(({ l, c }) => ({ l: l * 0.4 + 0.4, c: Math.min(c * 0.28, 0.024) })),
                      own: { glow: "#ffffff" },
                  },
        brings: {
            scene: "forest",
            sceneStrength: 70,
            glowFrom: "own",
            glowShape: "whole",
            glowStrength: 25,
            lines: "none",
            depth: "soft",
        },
        keeps: 0.4,
    },
    {
        id: "under-water",
        label: "Under water",
        detail: "Light from above and bubbles, and red is the first color to go",
        dyes: (isDark) =>
            isDark
                ? {
                      window: to(0.35, 0.078, 210),
                      foot: to(0.145, 0.052, 248),
                      sheet: to(0.215, 0.05, 225),
                      panel: to(0.27, 0.056, 222),
                      text: to(0.955, 0.025, 195),
                      quiet: to(0.78, 0.05, 205),
                      accent: to(0.83, 0.12, 190, 0.45),
                      sign: tinted(200, 0.11, 0.42),
                      folder: tinted(195, 0.11, 0.4),
                      own: { glow: "#8ff5e8 to #1c7fb8", weatherColor: "#a8f0ee" },
                  }
                : {
                      window: to(0.92, 0.055, 192),
                      foot: to(0.8, 0.09, 222),
                      sheet: to(0.972, 0.018, 200),
                      panel: to(0.985, 0.012, 200),
                      text: to(0.28, 0.062, 232),
                      quiet: to(0.44, 0.065, 225),
                      accent: to(0.48, 0.11, 218, 0.5),
                      sign: tinted(208, 0.12, 0.4),
                      folder: tinted(205, 0.12, 0.4),
                      own: { glow: "#eafffb to #2fa3d6", weatherColor: "#2f9cc4" },
                  },
        brings: {
            glowFrom: "own",
            glowShape: "lamp",
            glowStrength: 75,
            weather: "bubbles",
            weatherStrength: 45,
            scene: "reef",
            sceneStrength: 75,
            corners: "round",
            motion: "slow",
        },
        keeps: 0.5,
    },
];
