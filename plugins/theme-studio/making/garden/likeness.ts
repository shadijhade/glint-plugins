// How much two looks are alike, by their colors and by all that can be chosen besides.

import { distance, middle } from "../color.ts";
import type { How } from "../garden.ts";
import { sidesOf } from "../modes.ts";
import { OPTIONS } from "../options.ts";
import type { Seen, Theme } from "../theme.ts";
import { type Look, lookOf } from "./bud.ts";
import { BESIDE, valueOf } from "./options.ts";

/** How much each color and each option counts when two looks are compared. All other options count as `OTHERS`. */
const COLORS = { window: 5, sheet: 5, accent: 5, text: 2, folder: 2, sidebar: 1.5, head: 1, toolbar: 1, selection: 1 };
const WEIGHTS: Readonly<Record<string, number>> = {
    scene: 3,
    icons: 3,
    pattern: 2,
    sheet: 2,
    corners: 2,
    head: 2,
    tabs: 2,
    sidebar: 2,
    font: 1.5,
    headFont: 1.5,
};
const OTHERS = 0.7;

/** How much two looks are alike, from 0 to 1. */
export const likeness = (one: Theme, other: Theme, seen: How["seen"]): number =>
    alike(lookOf(one, seen), lookOf(other, seen));

/** The same for two looks whose colors are known already. */
export function alike(one: Look, other: Look): number {
    const [sides, others] = [sidesOf(one.theme), sidesOf(other.theme)];
    const both = sides.filter((side) => others.includes(side)).map(Number);
    const pairs = both.length > 0 ? both.map((side) => [side, side]) : [[Number(sides[0]), Number(others[0])]];
    const colors = pairs.map(([side, otherSide]) => colorsAlike(one.seen[side], other.seen[otherSide]));
    const all = colors.reduce((sum, each) => sum + each, 0) / colors.length;
    return 0.55 * all + 0.45 * optionsAlike(one.theme, other.theme);
}

function colorsAlike(one: Seen, other: Seen): number {
    let [far, all] = [0, 0];
    for (const [key, weight] of Object.entries(COLORS)) {
        far += weight * Math.min(1, distance(middle(one[key]), middle(other[key])) / 0.25);
        all += weight;
    }
    return 1 - far / all;
}

function optionsAlike(one: Theme, other: Theme): number {
    let far = 0;
    for (const key of [...Object.keys(OPTIONS), ...Object.keys(BESIDE)]) {
        const [a, b] = [valueOf(one, key), valueOf(other, key)];
        if (a !== b) far += OPTIONS[key]?.isLevel ? Math.abs(Number(a) - Number(b)) / 100 : (WEIGHTS[key] ?? OTHERS);
    }
    return Math.max(0, 1 - far / 16);
}
