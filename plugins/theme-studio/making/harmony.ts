// Five colors that go together. Each is a handle on the wheel, and a rule says how far they are from one another, so
// that the others turn with the one that is dragged.

import { type Lch, strongest, turned, wayRound } from "./color.ts";

/** A rule for the handles on the wheel. */
export interface Harmony {
    id: string;
    label: string;
    detail: string;
    /** How far each handle is from the first, in degrees round the wheel. Where the rule doesn't say that, there are none. */
    turns: readonly number[];
}

/** All the rules there are, from the plainest to the most colorful. */
export const HARMONIES: readonly Harmony[] = [
    { id: "free", label: "Free", detail: "Each handle moves by itself", turns: [] },
    { id: "together", label: "Together", detail: "All of them turn as one", turns: [] },
    {
        id: "one",
        label: "One color",
        detail: "Lighter and darker, stronger and paler",
        turns: [0, 0, 0, 0, 0],
    },
    { id: "neighbors", label: "Neighbors", detail: "Colors side by side on the wheel", turns: [0, 36, 72, 324, 18] },
    { id: "opposite", label: "Opposite", detail: "Two colors that face each other", turns: [0, 180, 180, 0, 180] },
    {
        id: "split",
        label: "Split",
        detail: "One color and the two beside its opposite",
        turns: [0, 150, 210, 210, 150],
    },
    { id: "triangle", label: "Triangle", detail: "Three colors, equally far apart", turns: [0, 120, 240, 240, 120] },
    { id: "square", label: "Square", detail: "Four colors, equally far apart", turns: [0, 180, 90, 270, 180] },
    { id: "five", label: "Five corners", detail: "Five colors, equally far apart", turns: [0, 144, 216, 72, 288] },
    {
        id: "golden",
        label: "Golden angle",
        detail: "Spaced like the seeds of a sunflower",
        turns: [0, 137.5, 275, 52.5, 190],
    },
];

/** How light and how strong the four others are beside a strong first one. */
const BESIDE = [
    { l: 0.66, part: 0.95 },
    { l: 0.86, part: 0.82 },
    { l: 0.48, part: 0.7 },
    { l: 0.78, part: 0.5 },
] as const;

/** No color is stronger than this beside the others by itself. Some could be: a screen has a pink of 0.32. */
const LOUDEST = 0.19;

/** Where the others are while no handle follows another. */
const FREE = [0, 160, 200, 45, 320];

/** So far from the handles, no rule fits any more. */
const FAR = 14;

/** How far in strength two handles are from each other that are less than so many degrees apart. */
const APART = 0.15;
const BESIDE_ANOTHER = 8;

/** Below this part of its strength, a color is a gray that a handle can't be measured by. */
const GRAY = 0.004;

const clamp = (value: number, least = 0, most = 1): number => Math.min(most, Math.max(least, value));

/** How strong a color is: 0 for a gray, and 1 for the strongest that a screen has there. */
export function strengthOf({ l, c, h }: Lch): number {
    return c < 0.0005 ? 0 : clamp(c / Math.max(strongest(l, h), 0.0005));
}

/** The color of this light and this place on the wheel that is so strong, from 0 to 1. */
export const withStrength = (l: number, h: number, strength: number): Lch => {
    return { l, c: strongest(l, h) * strength, h: turned(h) };
};

/** Five colors that begin with this one and stand as `harmony` says, with strengths and lights that go together. */
export function arranged(first: Lch, harmony: Harmony): Lch[] {
    const turns = harmony.turns.length > 0 ? harmony.turns : FREE;
    const vivid = 0.55 + 0.45 * Math.sqrt(strengthOf(first));
    const others = BESIDE.map(({ l, part }, at) => {
        const other = withStrength((l + brightest(first.h + turns[at + 1])) / 2, first.h + turns[at + 1], part * vivid);
        return { ...other, c: Math.min(other.c, LOUDEST) };
    });
    return [first, ...others];
}

/** How light a color with this place on the wheel is where it is the most itself: yellow is light, and blue is dark. */
export function brightest(h: number): number {
    const lights = Array.from({ length: 24 }, (_, step) => 0.45 + step * 0.0225);
    const strengths = lights.map((l) => strongest(l, h));
    return lights[strengths.indexOf(Math.max(...strengths))];
}

/**
 * The handles once the one at `which` was dragged to another strength and another place on the wheel. The others turn
 * with it as `harmony` says, and get stronger or paler by as much as it does.
 */
export function moved(points: readonly Lch[], which: number, to: { c: number; h: number }, harmony: Harmony): Lch[] {
    const [was, is] = [points[which], { l: points[which].l, c: to.c, h: turned(to.h) }];
    const turns = harmony.id === "together" ? points.map(({ h }) => h) : harmony.turns;
    const times = strengthOf(was) < GRAY ? 1 : strengthOf(is) / strengthOf(was);
    return points.map((point, at) => {
        if (at === which) return is;
        if (turns.length === 0) return point;
        return withStrength(point.l, is.h + turns[at] - turns[which], clamp(strengthOf(point) * times));
    });
}

/**
 * The handles as `harmony` has them round the one at `which`, each as light and as strong as it is. Only where it would lie
 * on another one it is stronger or paler, so that each can be taken.
 */
export function standing(points: readonly Lch[], which: number, harmony: Harmony): Lch[] {
    const all = moved(points, which, points[which], harmony);
    if (harmony.turns.length === 0) return all;
    const others = points.map((_, at) => at).filter((at) => at !== which);
    for (const [before, at] of others.entries()) {
        const beside = [which, ...others.slice(0, before)].map((other) => all[other]);
        const taken = beside.filter(({ h }) => Math.abs(wayRound(h, all[at].h)) < BESIDE_ANOTHER).map(strengthOf);
        all[at] = withStrength(all[at].l, all[at].h, freeNear(strengthOf(all[at]), taken));
    }
    return all;
}

/** The strength nearest to `strength` that is `APART` from all that are `taken`. */
function freeNear(strength: number, taken: readonly number[]): number {
    const isFree = (one: number) => taken.every((other) => Math.abs(one - other) > APART - 0.001);
    const edges = taken.flatMap((other) => [other - APART, other + APART]).filter((one) => one >= 0 && one <= 1);
    const [nearest] = [strength, ...edges]
        .filter(isFree)
        .sort((one, other) => Math.abs(one - strength) - Math.abs(other - strength));
    return nearest ?? strength;
}

/** The rule that these colors are nearest to. Where they follow none, no handle follows another. */
export function nearest(points: readonly Lch[]): Harmony {
    const [free, ...others] = HARMONIES;
    const rules = others.filter(({ turns }) => turns.length > 0);
    const strengths = points.map(strengthOf);
    const all = strengths.reduce((sum, strength) => sum + strength, 0) || 1;
    /** How far the handles are from where `turns` would have them. A pale one counts for less. */
    const off = ({ turns }: Harmony) => {
        const firsts = points.map(({ h }, at) => h - turns[at]);
        const first = middleOf(firsts, strengths);
        return firsts.reduce((sum, h, at) => sum + Math.abs(wayRound(first, h)) * strengths[at], 0) / all;
    };
    const best = rules.reduce((best, rule) => (off(rule) < off(best) - 0.01 ? rule : best));
    return off(best) <= FAR ? best : free;
}

/** The place on the wheel that is in the middle of others, each of which counts for so much. */
function middleOf(places: readonly number[], weights: readonly number[]): number {
    const sum = (of: (angle: number) => number) => {
        return places.reduce((sum, h, at) => sum + of((h * Math.PI) / 180) * weights[at], 0);
    };
    return turned((Math.atan2(sum(Math.sin), sum(Math.cos)) * 180) / Math.PI);
}
