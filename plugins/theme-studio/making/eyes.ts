// A theme as others see it: those who see fewer colors, and everybody whose screen stands in the sun.

import type { Sign } from "glint";
import { distance, eachOf, hexOf, isColor, light, middle, type Rgb, rgbOf } from "./color.ts";
import { type Palette, paletteOf, type Seen, SIGNS, styleOf, type Theme, withColors } from "./theme.ts";

/** Somebody who sees colors otherwise, or a place where everybody does. */
export interface Eye {
    id: string;
    label: string;
    detail: string;
    /** The sign for it, by its name at lucide.dev. */
    icon: Sign;
}

/** All that a theme can be looked at with. */
export const EYES: readonly Eye[] = [
    {
        id: "no-red",
        label: "Without red",
        icon: "cherry",
        detail: "Red is dark, and hard to tell from green. About 1 in 100 men see it this way.",
    },
    {
        id: "no-green",
        label: "Without green",
        icon: "leaf",
        detail: "Green and red look much the same. About 1 in 100 men see it this way.",
    },
    {
        id: "no-blue",
        label: "Without blue",
        icon: "droplet",
        detail: "Blue looks like green, and yellow like pink. Very few people see it this way.",
    },
    {
        id: "no-color",
        label: "Without color",
        icon: "contrast",
        detail: "Only light and dark are left, as in a black and white photo.",
    },
    {
        id: "sun",
        label: "In bright sun",
        icon: "sun",
        detail: "All colors are pale, and the dark ones look much the same.",
    },
    {
        id: "blur",
        label: "Blurred",
        icon: "glasses",
        detail: "Nothing small is left. What stands out now is what everybody sees first.",
    },
];

/**
 * How much of the red, the green and the blue light each part gets for an eye that lacks one kind of cones, by Machado,
 * Oliveira and Fernandes, "A Physiologically-based Model for Simulation of Color Vision Deficiency", 2009.
 */
const CONES: Readonly<Record<string, readonly Rgb[]>> = {
    "no-red": [
        [0.152286, 1.052583, -0.204868],
        [0.114503, 0.786281, 0.099216],
        [-0.003882, -0.048116, 1.051998],
    ],
    "no-green": [
        [0.367322, 0.860646, -0.227968],
        [0.280085, 0.672501, 0.047413],
        [-0.01182, 0.04294, 0.968881],
    ],
    "no-blue": [
        [1.255528, -0.076749, -0.178779],
        [-0.078411, 0.930809, 0.147602],
        [0.004733, 0.691367, 0.3039],
    ],
};

/** How much light of the sun comes back from a screen, where 1 is what its white gives. */
const SUN = 0.07;

/** From how far apart on two colors are told apart by anybody, and up to where they hardly are. */
const [APART, NEAR] = [0.1, 0.05];

const linear = (part: number): number => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4);
const curved = (part: number): number => (part <= 0.0031308 ? part * 12.92 : 1.055 * part ** (1 / 2.4) - 0.055);

/** The color that `eye` sees where others see `color`. */
export function through(eye: string, color: string): string {
    const [red, green, blue] = rgbOf(color).map(linear);
    const shown = (parts: readonly number[]) => {
        const [r, g, b] = parts.map((part) => curved(Math.min(1, Math.max(0, part))));
        return hexOf([r, g, b]);
    };
    if (eye in CONES) return shown(CONES[eye].map(([r, g, b]) => r * red + g * green + b * blue));
    if (eye === "no-color") return shown(Array(3).fill(light(color)));
    if (eye === "sun") return shown([red, green, blue].map((part) => (part + SUN) / (1 + SUN)));
    return color;
}

/** The parts of the window that show what is behind them as long as a theme gives them no ground of their own. */
const PARTS_ON_THE_WINDOW = ["title", "sidebar", "head", "toolbar", "preview"];

/** What a shape in a drawing is painted in. */
const PAINT = /\b((?:fill|stroke|stop-color)\s*[=:]\s*["']?\s*)(#[\da-f]{6}|#[\da-f]{3}|white|black)\b/gi;

/** `theme` in the colors that `eye` sees, with those of its drawings, to be shown beside the theme itself. */
export function seenThrough(theme: Theme, eye: string, seen: { light: Seen; dark: Seen }): Theme {
    const see = (color: string) => through(eye, color);
    const colorsOn = (isDark: boolean): Palette => {
        const named = paletteOf(theme, isDark);
        const all = Object.entries(isDark ? seen.dark : seen.light);
        const there = all.filter(([key]) => named[key] || !PARTS_ON_THE_WINDOW.includes(key));
        return Object.fromEntries(there.map(([key, fill]) => [key, eachOf(fill, see)]));
    };
    const painted = { ...theme, style: repainted(styleOf(theme), see) as Record<string, unknown> };
    return withColors(withColors(painted, false, colorsOn(false)), true, colorsOn(true));
}

/** `value` with each color in it changed: one that stands alone, and those that drawings are painted in. */
function repainted(value: unknown, change: (color: string) => string): unknown {
    if (isColor(value)) return change(value);
    if (typeof value === "string") return value.replace(PAINT, (_, before, color) => before + change(longOf(color)));
    if (Array.isArray(value)) return value.map((one) => repainted(one, change));
    if (Object(value) !== value) return value;
    return Object.fromEntries(Object.entries(value as object).map(([key, one]) => [key, repainted(one, change)]));
}

/** "#rrggbb" for a color as drawings have it: "#fff" and "white" too. */
function longOf(color: string): string {
    if (color.length === 4) return color.replace(/[\da-f]/gi, "$&$&");
    return { white: "#ffffff", black: "#000000" }[color.toLowerCase()] ?? color;
}

/** Which of the signs' colors, the accent and the folders `eye` hardly tells apart though others do, nearest first. */
export function alike(seen: Seen, eye: string): [one: string, other: string][] {
    const keys = [...SIGNS, "accent", "folder"];
    const [plain, other] = [(key: string) => middle(seen[key]), (key: string) => through(eye, middle(seen[key]))];
    return keys
        .flatMap((one, at) => keys.slice(at + 1).map((two): [string, string] => [one, two]))
        .filter(([one, two]) => distance(plain(one), plain(two)) >= APART)
        .map(([one, two]) => ({ pair: [one, two] as [string, string], far: distance(other(one), other(two)) }))
        .filter(({ far }) => far < NEAR)
        .sort((one, two) => one.far - two.far)
        .map(({ pair }) => pair);
}
