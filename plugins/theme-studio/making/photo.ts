// A theme from a picture: the colors that the eye remembers of it, and eight ways to see them as a theme.

import type { Theme } from "glint";
import {
    changed,
    colorOf,
    colorsOf,
    distance,
    hexOf,
    isDark as isDarkColor,
    type Lch,
    lchOf,
    mixed,
    readable,
    textOf,
    turned,
    wayRound,
} from "./color.ts";
import { type Palette, SIGNS } from "./theme.ts";

/** A picture as a canvas gives it: the red, the green, the blue and the opacity of each pixel. */
export interface Pixels {
    data: Uint8ClampedArray;
    width: number;
    height: number;
}

/** A color of a picture, and the part of the picture that has it, from 0 to 1. */
export interface Main {
    color: string;
    share: number;
}

/** A way to see the colors of a picture as a theme. */
export interface Reading {
    id: string;
    label: string;
    /** The theme that these colors become, with this name. */
    make(colors: readonly Main[], name: string): Theme;
}

const clamp = (value: number, least = 0, most = 1): number => Math.min(most, Math.max(least, value));

// --------------------------------------------------------------------------------------------- The colors of a picture

/** One or more colors that are nearly the same: where they are for the eye, and how much of the picture they are. */
interface Spot {
    l: number;
    a: number;
    b: number;
    /** How many pixels have it. */
    many: number;
    /** How much it is noticed: strong colors more than gray ones, and soft edges hardly at all. */
    weight: number;
}

/** How much a difference in light counts beside one in color: a shadow on something red is still red. */
const LIGHT = 0.75;

/** How many groups the colors are put into at first. */
const GROUPS = 18;

/** How far apart two groups are at least: less in a picture that has little contrast. */
const NEAREST = [0.03, 0.075] as const;

/** Colors that are so near to the main one of a group are taken for the same. */
const SAME = 0.04;

/** How much a pixel counts that is only the soft edge between two others, and how far apart those two have to be. */
const EDGE = 0.1;
const STEP = 60;

/** What is less than this part of all that is noticed isn't remembered. */
const TINY = 0.0015;

/** So far from all others, a color is as new as it can be. */
const NEW = 0.18;

/**
 * The colors that one remembers of a picture, the largest first and `most` of them at the most. They aren't averages: a
 * small red boat on a gray sea is one of them. See-through pixels don't count, and where all are, there are no colors.
 */
export function mainColors(pixels: Pixels, most = 6): Main[] {
    const spots = spotsOf(pixels);
    if (spots.length === 0) return [];
    const near = clamp(spreadOf(spots) * 0.5, ...NEAREST);
    const faces = merged(grouped(spots), near).map(faceOf);
    const main = remembered(faces, most);
    const shares = main.map(() => 0);
    for (const face of faces) shares[nearestOf(face, main)] += face.many;
    const all = shares.reduce((sum, many) => sum + many, 0);
    return main
        .map((face, at) => ({ color: colorOfSpot(face), share: shares[at] / all }))
        .sort((one, other) => other.share - one.share);
}

/** All colors of a picture, where those with the same five bits of red, green and blue are one. */
function spotsOf({ data, width, height }: Pixels): Spot[] {
    const sums = new Float64Array(5 << 15);
    for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
            const at = (y * width + x) * 4;
            if (data[at + 3] < 128) continue;
            const [left, right] = [x > 0 ? at - 4 : at, x < width - 1 ? at + 4 : at];
            const [over, under] = [y > 0 ? at - width * 4 : at, y < height - 1 ? at + width * 4 : at];
            const much = isBetween(data, at, left, right) || isBetween(data, at, over, under) ? EDGE : 1;
            const key = 5 * (((data[at] >> 3) << 10) | ((data[at + 1] >> 3) << 5) | (data[at + 2] >> 3));
            for (let part = 0; part < 3; part += 1) sums[key + part] += (data[at + part] / 255) * much;
            sums[key + 3] += much;
            sums[key + 4] += 1;
        }
    }
    const spots: Spot[] = [];
    for (let key = 0; key < sums.length; key += 5) {
        const [red, green, blue, much, many] = sums.subarray(key, key + 5);
        if (many > 0) spots.push(spotOf(hexOf([red / much, green / much, blue / much]), many, much));
    }
    return spots;
}

/** Whether a pixel is only the way from the one before it to the one after it, as at the soft edge of a shape. */
function isBetween(data: Uint8ClampedArray, at: number, before: number, after: number): boolean {
    let [step, bend] = [0, 0];
    for (let part = 0; part < 3; part += 1) {
        step += Math.abs(data[before + part] - data[after + part]);
        bend += Math.abs(2 * data[at + part] - data[before + part] - data[after + part]);
    }
    return step > STEP && bend < step * 0.8;
}

function spotOf(color: string, many: number, much: number): Spot {
    const { l, c, h } = lchOf(color);
    const turn = (h * Math.PI) / 180;
    return { l: l * LIGHT, a: c * Math.cos(turn), b: c * Math.sin(turn), many, weight: much * (0.03 + c) };
}

const colorOfSpot = ({ l, a, b }: Spot): string =>
    colorOf({ l: l / LIGHT, c: Math.hypot(a, b), h: (Math.atan2(b, a) * 180) / Math.PI });

const farOf = (one: Spot, other: Spot): number => Math.hypot(one.l - other.l, one.a - other.a, one.b - other.b);

/** Which of `all` is nearest to `spot`. */
function nearestOf(spot: Spot, all: readonly Spot[]): number {
    let [nearest, least] = [0, Infinity];
    for (let at = 0; at < all.length; at += 1) {
        const [l, a, b] = [spot.l - all[at].l, spot.a - all[at].a, spot.b - all[at].b];
        const far = l * l + a * a + b * b;
        if (far < least) [nearest, least] = [at, far];
    }
    return nearest;
}

/** What is in the middle of `spots`, as many and as much noticed as all of them. */
function middleOf(spots: readonly Spot[]): Spot {
    const middle = { l: 0, a: 0, b: 0, many: 0, weight: 0 };
    for (const { l, a, b, many, weight } of spots) {
        middle.l += l * weight;
        middle.a += a * weight;
        middle.b += b * weight;
        middle.many += many;
        middle.weight += weight;
    }
    const { weight } = middle;
    return { ...middle, l: middle.l / weight, a: middle.a / weight, b: middle.b / weight };
}

/** How far the colors of a picture are from their middle. */
function spreadOf(spots: readonly Spot[]): number {
    const middle = middleOf(spots);
    const all = spots.reduce((sum, spot) => sum + spot.weight * farOf(spot, middle) ** 2, 0);
    return Math.sqrt(all / middle.weight);
}

const heaviest = (spots: readonly Spot[]): Spot =>
    spots.reduce((best, spot) => (spot.weight > best.weight ? spot : best));

/** The spots in groups of those that are near to one another. Even a small color far from all others has a group. */
function grouped(spots: readonly Spot[]): Spot[][] {
    let middles = [heaviest(spots)];
    const far = spots.map((spot) => farOf(spot, middles[0]));
    while (middles.length < GROUPS) {
        const worth = far.map((far, at) => far * far * Math.sqrt(spots[at].weight));
        const next = worth.reduce((best, much, at) => (much > worth[best] ? at : best), 0);
        if (worth[next] === 0) break;
        middles.push(spots[next]);
        for (let at = 0; at < spots.length; at += 1) far[at] = Math.min(far[at], farOf(spots[at], spots[next]));
    }
    let groups: Spot[][] = [];
    for (let round = 0; round < 10; round += 1) {
        const next = middles.map((): Spot[] => []);
        for (const spot of spots) next[nearestOf(spot, middles)].push(spot);
        groups = next.filter((group) => group.length > 0);
        middles = groups.map(middleOf);
    }
    return groups;
}

/** The groups, where any two that are nearer than `near` have become one. */
function merged(groups: readonly Spot[][], near: number): Spot[][] {
    const left = groups.map((group) => ({ group, middle: middleOf(group) }));
    for (;;) {
        let [first, second, least] = [-1, -1, near];
        for (let one = 0; one < left.length; one += 1) {
            for (let other = one + 1; other < left.length; other += 1) {
                const far = farOf(left[one].middle, left[other].middle);
                if (far < least) [first, second, least] = [one, other, far];
            }
        }
        if (first < 0) return left.map(({ group }) => group);
        const group = [...left[first].group, ...left[second].group];
        left[first] = { group, middle: middleOf(group) };
        left.splice(second, 1);
    }
}

/** The color that a group is remembered by: the one it has most of, and not the middle of all. */
function faceOf(group: readonly Spot[]): Spot {
    const peak = heaviest(group);
    const { many, weight } = middleOf(group);
    return { ...middleOf(group.filter((spot) => farOf(spot, peak) < SAME)), many, weight };
}

/** The largest of `faces`, and then one after another that is strong, stands out and isn't like those before it. */
function remembered(faces: readonly Spot[], most: number): Spot[] {
    const { many: all, weight } = middleOf(faces);
    const worth = faces.map((face) => {
        const stands = faces.reduce((sum, other) => sum + (other.many / all) * farOf(face, other), 0);
        return (face.weight / weight) ** 0.35 * (0.05 + Math.hypot(face.a, face.b) + stands);
    });
    const main = [faces.reduce((largest, face) => (face.many > largest.many ? face : largest))];
    while (main.length < most) {
        const news = faces.map((face, at) => {
            if (face.weight / weight < TINY) return 0;
            return worth[at] * Math.min(1, Math.min(...main.map((other) => farOf(face, other))) / NEW);
        });
        const next = news.reduce((best, much, at) => (much > news[best] ? at : best), 0);
        if (news[next] === 0) break;
        main.push(faces[next]);
    }
    return main;
}

// --------------------------------------------------------------------------------------------------- What they are for

/** A color of the picture by its light, its strength and its place on the wheel. */
interface Tone extends Lch {
    share: number;
}

/** The picture's colors, by what they are good for. */
interface Cast {
    /** All of them, the largest first. */
    all: readonly Tone[];
    /** The largest one, and the next that is large too. Where none is, both are the same. */
    ground: Tone;
    other: Tone;
    /** Whether the picture is more dark than light. */
    isDark: boolean;
    /** How strong its strongest colors are. */
    strength: number;
}

/** Below this strength, a color is a gray. */
const GRAY = 0.025;

/** A picture without any color of its own. */
const NOTHING: readonly Main[] = [{ color: "#8a8a8a", share: 1 }];

function castOf(colors: readonly Main[]): Cast {
    const all = (colors.length > 0 ? colors : NOTHING)
        .map(({ color, share }): Tone => ({ ...lchOf(color), share }))
        .sort((one, other) => other.share - one.share);
    const [ground, ...rest] = all;
    const whole = all.reduce((sum, { share }) => sum + share, 0) || 1;
    const strengths = all.map(({ c }) => c).sort((one, other) => other - one);
    return {
        all,
        ground,
        other: rest.find(({ share }) => share >= 0.12 * whole) ?? ground,
        isDark: all.reduce((sum, { l, share }) => sum + l * share, 0) / whole < 0.52,
        strength: strengths.slice(0, 3).reduce((sum, c) => sum + c, 0) / Math.min(3, strengths.length),
    };
}

const apart = (one: Lch, other: Lch): number => Math.abs(wayRound(one.h, other.h));

/** Whether a color is a yellow, which is brown or olive once it is dark. */
const isYellow = ({ h }: Lch): boolean => h > 62 && h < 118;

/** Whether a color is an orange or a yellow. */
const isWarm = ({ h }: Lch): boolean => h > 40 && h < 118;

/**
 * The two colors that stand out most over light or over dark files: the first for what is written or marked, the second
 * for folders. Where the picture has no other, the second is the first one a little lighter or darker.
 */
function leaders({ all, ground }: Cast, isDark: boolean): [Tone, Tone] {
    const worth = (tone: Tone): number => {
        const isOther = ground.c < GRAY ? 0.7 : Math.min(1, apart(tone, ground) / 70);
        const fits = 1 - 0.7 * Math.abs(tone.l - (isDark ? 0.78 : 0.56));
        const isMud = !isDark && isYellow(tone);
        const size = 0.6 + 0.4 * Math.min(1, tone.share * 12);
        return Math.min(0.2, tone.c) * (0.55 + 0.45 * isOther) * fits * size * (isMud ? 0.5 : 1);
    };
    const [first, ...rest] = [...all].sort((one, other) => worth(other) - worth(one));
    const second = rest.find((tone) => tone.c > 0.035 && apart(first, tone) > 30) ??
        rest.find((tone) => Math.hypot(tone.l - first.l, tone.c - first.c) > 0.16) ?? {
            ...first,
            l: first.l + (isDark ? 0.14 : -0.14),
        };
    // A pale color can't be written in on white, but folders can have it.
    return !isDark && first.l - second.l > 0.15 ? [second, first] : [first, second];
}

/** `tone` so light and so strong. A yellow that gets darker goes to ochre and not to olive, as with a painter. */
function shaded(tone: Lch, l: number, c: number): string {
    const strength = tone.c < GRAY ? Math.min(tone.c, c) : c;
    if (!isYellow(tone)) return colorOf({ l, c: strength, h: tone.h });
    const down = clamp((0.82 - l) / 0.4);
    return colorOf({ l, c: strength * (1 - 0.25 * down), h: tone.h + (56 - tone.h) * down });
}

/** `tone` so light, and as strong as it is or a little stronger, as one remembers it. */
const alive = (tone: Lch, l: number, least = 0.08, most = 0.2): string =>
    shaded(tone, l, clamp(tone.c * 1.25, least, most));

/** `tone` so light, and no stronger than `most`. */
const pale = (tone: Lch, l: number, most: number): string => shaded(tone, l, Math.min(most, tone.c * 1.3));

/** The ground from one color to another. Where the two would have mud between them, the second is nearly gray. */
function groundOf(one: Lch, other: Lch, light: (l: number) => number, most: number, at = 180): string {
    const isFriend = apart(one, other) < 110 || Math.min(one.c, other.c) < GRAY;
    const [from, to] = [pale(one, light(one.l), most), pale(other, light(other.l), isFriend ? most : most * 0.4)];
    return textOf({ from, to: distance(from, to) < 0.02 ? undefined : to, at });
}

/** The place on the wheel of each sign. */
const HUES = { red: 25, orange: 52, yellow: 88, green: 150, teal: 190, blue: 258, purple: 300, pink: 350 };

/** How light and how strong signs are, and how far each goes to the color of the picture that is nearest to it. */
type Inks = readonly [l: number, c: number, pull: number];

function signsOf({ all }: Cast, sheet: string, [l, c, pull]: Inks): Palette {
    const strong = all.filter((tone) => tone.c > 0.05);
    const signs = SIGNS.map((name) => {
        const own = { l: name === "yellow" ? l + 0.04 : l, c, h: HUES[name] };
        const [near] = strong.filter((tone) => apart(own, tone) < 26).sort((a, b) => apart(own, a) - apart(own, b));
        const h = near ? own.h + wayRound(own.h, near.h) * pull : own.h;
        return [name, readable(colorOf({ l: own.l, c: near ? c * 1.15 : c, h }), [sheet], 3.1)];
    });
    return Object.fromEntries(signs);
}

/** What a way to see a picture says about one side. The rest is worked out from it. */
interface Wanted {
    window: string;
    sidebar?: string;
    sheet: string;
    panel?: string;
    text?: string;
    accent: string;
    /** Where the accent goes to. */
    second?: string;
    folder: string;
    inks?: Inks;
    /** Whatever else it has a color for. */
    more?: Palette;
}

/** All colors of a side. What is read is as light or as dark as it has to be for that. */
function sideOf(cast: Cast, isDark: boolean, { window, sheet, accent, second, folder, ...wanted }: Wanted): Palette {
    const panel = wanted.panel ?? changed(sheet, ({ l }) => ({ l: isDark ? l + 0.045 : Math.min(1, l + 0.015) }));
    // A dark window or sidebar beside light files has light words, which Glint sees to.
    const beside = [...colorsOf(window), ...(wanted.sidebar ? [wanted.sidebar] : [])];
    const grounds = [sheet, panel, ...beside.filter((color) => isDarkColor(color) === isDark)];
    const { h } = lchOf(sheet);
    const ink = wanted.text ?? colorOf(isDark ? { l: 0.955, c: 0.014, h } : { l: 0.25, c: 0.04, h });
    const text = readable(ink, grounds, 7);
    const first = readable(accent, grounds, 4.5);
    const least = cast.strength < GRAY ? 0.03 : 0.08;
    const inks = wanted.inks ?? [isDark ? 0.77 : 0.58, clamp(cast.strength * 1.1, least, 0.15), 0.5];
    return {
        window,
        sheet,
        panel,
        text,
        quiet: readable(mixed(text, sheet, 0.36), grounds, 4.6),
        accent: second ? textOf({ from: first, to: readable(second, grounds, 3), at: 90 }) : first,
        folder: readable(folder, [sheet], isDark ? 3 : 1.7),
        ...signsOf(cast, sheet, inks),
        ...(wanted.sidebar ? { sidebar: wanted.sidebar } : {}),
        ...wanted.more,
    };
}

/** The color nearest to `color` that either black or white words can be read on. */
function underWords(color: string): string {
    const [bright, dark] = ["#0e0e0e", "#f6f6f6"].map((ink) => readable(color, [ink], 4.6));
    return distance(color, bright) < distance(color, dark) ? bright : dark;
}

/** What folders look like in these colors: gold rather than brown, and in the strong color rather than gray. */
function folderOf([first, second]: readonly [Tone, Tone], isDark: boolean, most = 0.16): string {
    const tone = second.c < GRAY ? first : second;
    return alive(tone, isDark ? 0.8 : isWarm(tone) ? 0.77 : 0.66, 0.09, most);
}

// ----------------------------------------------------------------------------------------------- The ways to see them

/** The scene that the picture's colors could be from. One in black and white has none. */
function sceneOf({ all, ground, isDark, strength }: Cast): string | undefined {
    if (strength < 0.01) return undefined;
    /** The part of the picture that is between two places on the wheel. */
    const part = (from: number, to: number) => {
        const there = all.filter(({ c, h }) => c > 0.03 && turned(h - from) < turned(to - from));
        return there.reduce((sum, { share }) => sum + share, 0);
    };
    const [green, blue, warm, violet] = [part(110, 180), part(195, 285), part(25, 110), part(285, 320)];
    const flat = all.filter(({ c, share }) => c > 0.12 && share > 0.05);
    if (flat.some((one) => flat.filter((other) => apart(one, other) > 55).length > 1)) return "shapes";
    if (isDark) {
        if (ground.c > 0.02 && blue > 0.25 && warm > 0.004) return "city";
        if (green > 0.25) return "forest";
        if (violet > 0.3) return "planets";
        return warm > 0.3 ? "dunes" : "peaks";
    }
    if (green > 0.12) return blue > 0.1 ? "meadow" : "forest";
    if (warm > 0.35) return "dunes";
    return blue > 0.3 ? "sea" : "peaks";
}

/** What there is to see by night, up to a place on the wheel. */
const NIGHTS: readonly (readonly [upTo: number, scene: string])[] = [
    [30, "rooftops"],
    [110, "city"],
    [170, "forest"],
    [225, "peaks"],
    [280, "sea"],
    [335, "planets"],
    [360, "rooftops"],
];

/** A way to see a picture. With a `mode`, it is for that side alone. */
interface Way extends Omit<Reading, "make"> {
    mode?: (cast: Cast) => boolean;
    /** The fonts, and what else isn't in the style. */
    beside?: Partial<Theme>;
    style: (cast: Cast, isDark: boolean) => Record<string, unknown>;
    side: (cast: Cast, isDark: boolean) => Wanted;
}

const WAYS: readonly Way[] = [
    {
        id: "true",
        label: "Faithful",
        mode: ({ isDark }) => isDark,
        style: (cast, isDark) => {
            const scene = sceneOf(cast);
            return {
                glowFrom: "own",
                glowShape: isDark ? "horizon" : "lamp",
                glowStrength: isDark ? 70 : 40,
                ...(scene ? { scene, sceneStrength: 90 } : {}),
                seeThrough: isDark ? 70 : 25,
                corners: "round",
            };
        },
        side: (cast, isDark) => {
            const pair = leaders(cast, isDark);
            const [accent, second] = pair;
            const { all, ground, other } = cast;
            if (isDark) {
                return {
                    window: groundOf(ground, other, (l) => clamp(l * 0.72, 0.17, 0.33), 0.13),
                    sheet: pale(ground, clamp(ground.l * 0.7, 0.19, 0.26), 0.03),
                    accent: alive(accent, 0.77),
                    folder: folderOf(pair, true),
                    more: { glow: textOf({ from: alive(accent, 0.72), to: alive(second, 0.72), at: 90 }) },
                };
            }
            const palest = all.find(({ l }) => l > 0.75) ?? ground;
            // An orange isn't one any more in a dark window, but brown.
            const deeps = all.filter((tone) => tone.share > 0.06 && tone.l < (isWarm(tone) ? 0.6 : 0.7));
            const [deep, deeper = deep] = [...deeps.filter((tone) => !isYellow(tone)), ...deeps.filter(isYellow)];
            return {
                window: deep
                    ? groundOf(deep, deeper, (l) => clamp(l, 0.24, 0.39), 0.13)
                    : groundOf(ground, other, (l) => clamp(l, 0.82, 0.95), 0.11),
                sheet: pale(palest, 0.975, 0.018),
                accent: alive(accent, 0.54),
                folder: folderOf(pair, false),
                more: { glow: pale(palest, 0.8, 0.14) },
            };
        },
    },
    {
        id: "calm",
        label: "Calm",
        style: () => ({
            sheet: "open",
            seeThrough: 100,
            glowStrength: 0,
            pattern: "hills",
            patternStrength: 45,
            lines: "none",
            tones: "muted",
            strokes: "thin",
            motion: "slow",
            density: "roomy",
            head: "large",
            headWeight: "thin",
            headChips: false,
            headBand: false,
            address: "plain",
            barShape: "flat",
        }),
        side: (cast, isDark) => {
            const [accent, second] = leaders(cast, isDark);
            const window = groundOf(cast.ground, cast.other, () => (isDark ? 0.235 : 0.94), isDark ? 0.026 : 0.024);
            return {
                window,
                sheet: colorsOf(window)[0],
                accent: shaded(accent, isDark ? 0.8 : 0.5, Math.min(0.075, accent.c)),
                folder: shaded(second, isDark ? 0.74 : 0.72, Math.min(0.065, second.c)),
                inks: [isDark ? 0.75 : 0.58, 0.05, 0.7],
            };
        },
    },
    {
        id: "bold",
        label: "Bold",
        beside: { backdrop: "solid", headFont: "Bahnschrift", textWeight: "semibold" },
        style: () => ({
            corners: "square",
            lines: "bold",
            depth: "hard",
            sheet: "islands",
            seeThrough: 0,
            glowStrength: 0,
            icons: "block",
            marks: "solid",
            strokes: "thick",
            motion: "springy",
            head: "poster",
            headWeight: "heavy",
            headCase: "upper",
            headPicture: false,
            headChips: false,
            headBand: false,
            tabs: "folder",
            barShape: "strip",
        }),
        side: (cast, isDark) => {
            const [first, second] = leaders(cast, true);
            const isThird = (tone: Tone) => tone.c > 0.05 && apart(tone, first) > 25 && apart(tone, second) > 25;
            const third = cast.all.find(isThird) ?? cast.ground;
            const block = (tone: Tone, least = 0.55) => {
                if (tone.c < GRAY) return underWords(colorOf(tone));
                const l = clamp(tone.l, isYellow(tone) ? 0.75 : least, 0.86);
                return underWords(colorOf({ l, c: clamp(tone.c * 1.35, 0.11, l > 0.8 ? 0.16 : 0.23), h: tone.h }));
            };
            return {
                window: isDark ? pale(cast.ground, 0.12, 0.02) : pale(third, clamp(third.l, 0.8, 0.92), 0.16),
                sidebar: block(second, 0.4),
                sheet: isDark ? pale(cast.ground, 0.17, 0.02) : pale(cast.ground, 0.985, 0.012),
                panel: isDark ? undefined : "#ffffff",
                text: isDark ? "#ffffff" : "#0c0c0c",
                accent: shaded(first, isDark ? 0.78 : 0.5, clamp(first.c * 1.35, 0.11, 0.22)),
                folder: block(second),
                more: {
                    title: block(first),
                    head: block(first),
                    toolbar: isDark ? block(third) : "#111111",
                    selection: block(second, 0.7),
                    line: isDark ? "#ffffff" : "#111111",
                },
            };
        },
    },
    {
        id: "night",
        label: "At night",
        mode: () => true,
        style: (cast) => {
            const [{ c, h }] = leaders(cast, true);
            return {
                glowFrom: "own",
                glowShape: "horizon",
                glowStrength: 100,
                seeThrough: 100,
                scene: c < GRAY ? "peaks" : NIGHTS.find(([upTo]) => h <= upTo)?.[1],
                sceneStrength: 85,
                weather: "stars",
                weatherStrength: 25,
                corners: "round",
                cornerBar: "full",
                depth: "deep",
                icons: "neon",
                head: "huge",
                headChips: false,
                address: "pill",
            };
        },
        side: (cast) => {
            const pair = leaders(cast, true);
            const [accent, second] = pair;
            return {
                window: textOf({ from: pale(cast.ground, 0.14, 0.035), to: pale(accent, 0.25, 0.09) }),
                sheet: pale(cast.ground, 0.165, 0.025),
                accent: alive(accent, 0.8, 0.12, 0.22),
                second: alive(second, 0.82, 0.12, 0.2),
                folder: folderOf(pair, true, 0.2),
                inks: [0.8, clamp(cast.strength * 1.3, 0.1, 0.18), 0.6],
                more: {
                    glow: textOf({
                        from: alive(accent, 0.7, 0.12, 0.24),
                        to: alive(second, 0.7, 0.12, 0.24),
                        at: 90,
                    }),
                },
            };
        },
    },
    {
        id: "paper",
        label: "On paper",
        mode: () => false,
        beside: { backdrop: "solid", headFont: "Georgia" },
        style: () => ({
            pattern: "dots",
            patternStrength: 100,
            film: "grain",
            glowStrength: 0,
            seeThrough: 25,
            corners: "slight",
            lines: "clear",
            depth: "none",
            rows: "ruled",
            tiles: "polaroid",
            marks: "line",
            tones: "two",
            strokes: "thin",
            head: "poster",
            headWeight: "regular",
            headPicture: false,
            headChips: false,
            headBand: false,
            address: "line",
            barShape: "flat",
        }),
        side: (cast) => {
            const pair = leaders(cast, false);
            const darkest = cast.all.reduce((dark, tone) => (tone.l < dark.l ? tone : dark));
            const window = mixed("#eee6d5", colorOf({ ...cast.ground, l: 0.9 }), 0.35);
            const ink = pale(darkest, 0.27, 0.07);
            return {
                window,
                sheet: "#f8f3e7",
                panel: "#fcf9f1",
                text: ink,
                accent: alive(pair[0], 0.52, 0.12, 0.19),
                folder: folderOf(pair, false),
                inks: [0.55, 0.11, 0.6],
                more: { line: mixed(window, ink, 0.28), patternColor: alive(pair[0], 0.6, 0.12, 0.19) },
            };
        },
    },
    {
        id: "one",
        label: "One color only",
        style: () => ({
            sheet: "open",
            seeThrough: 100,
            glowStrength: 0,
            pattern: "grid",
            patternStrength: 50,
            corners: "slight",
            lines: "clear",
            depth: "none",
            icons: "line",
            tones: "one",
            marks: "outline",
            strokes: "thin",
            head: "huge",
            headWeight: "thin",
            headChips: false,
            headBand: false,
            address: "line",
            barShape: "flat",
        }),
        side: (cast, isDark) => {
            const strongest = cast.all.reduce((best, tone) => (tone.c > best.c ? tone : best));
            const at = (l: number, c: number) => shaded(strongest, l, c);
            const signs = SIGNS.map((name, nth) => {
                return [name, isDark ? at(0.72 + (nth % 4) * 0.06, 0.15) : at(0.42 + (nth % 4) * 0.05, 0.15)];
            });
            return {
                window: isDark ? at(0.27, 0.11) : at(0.93, 0.05),
                sheet: isDark ? at(0.27, 0.11) : at(0.93, 0.05),
                text: isDark ? at(0.96, 0.024) : at(0.26, 0.12),
                accent: isDark ? at(0.86, 0.12) : at(0.42, 0.2),
                folder: isDark ? at(0.82, 0.11) : at(0.5, 0.18),
                more: { ...Object.fromEntries(signs), line: isDark ? at(0.5, 0.1) : at(0.72, 0.1) },
            };
        },
    },
    {
        id: "soft",
        label: "Soft",
        beside: { headFont: "Candara" },
        style: () => ({
            glowFrom: "own",
            glowShape: "whole",
            glowStrength: 45,
            seeThrough: 30,
            sheet: "card",
            corners: "full",
            lines: "none",
            icons: "glass",
            tones: "pastel",
            motion: "springy",
            head: "large",
            headBand: false,
            address: "pill",
        }),
        side: (cast, isDark) => {
            const [accent, second] = leaders(cast, isDark);
            const dusk = (color: string) => mixed(color, "#2b2745", 0.45);
            const window = isDark
                ? { from: dusk(shaded(accent, 0.31, 0.06)), to: dusk(shaded(second, 0.33, 0.065)), at: 150 }
                : { from: shaded(accent, 0.92, 0.045), to: shaded(second, 0.93, 0.05), at: 150 };
            return {
                window: textOf(window),
                sheet: isDark ? dusk(shaded(accent, 0.24, 0.02)) : shaded(accent, 0.985, 0.008),
                accent: isDark ? shaded(accent, 0.82, 0.09) : shaded(accent, 0.56, 0.13),
                folder: shaded(second, isDark ? 0.84 : 0.8, 0.09),
                inks: [isDark ? 0.82 : 0.62, 0.09, 0.4],
                more: { glow: textOf({ from: shaded(accent, 0.8, 0.1), to: shaded(second, 0.85, 0.1), at: 90 }) },
            };
        },
    },
    {
        id: "glass",
        label: "Behind glass",
        style: () => ({
            glowFrom: "own",
            glowShape: "corners",
            glowStrength: 100,
            seeThrough: 92,
            sheet: "islands",
            corners: "full",
            depth: "deep",
            icons: "glass",
            head: "large",
            headChips: false,
            headBand: false,
            address: "pill",
        }),
        side: (cast, isDark) => {
            const pair = leaders(cast, isDark);
            const [accent, second] = pair;
            const ground = cast.ground;
            const glow = isDark ? 0.62 : 0.73;
            return {
                window: textOf(
                    isDark
                        ? { from: pale(ground, 0.24, 0.07), to: pale(second, 0.34, 0.12), at: 135 }
                        : { from: pale(ground, 0.88, 0.08), to: pale(second, 0.87, 0.11), at: 135 },
                ),
                sheet: isDark ? pale(ground, 0.23, 0.03) : pale(ground, 0.985, 0.006),
                accent: pale(accent, isDark ? 0.8 : 0.5, 0.2),
                folder: folderOf(pair, isDark),
                more: { glow: textOf({ from: pale(accent, glow, 0.2), to: pale(second, glow, 0.2), at: 90 }) },
            };
        },
    },
];

/** All ways to see a picture as a theme, from the nearest to it to the freest. */
export const READINGS: readonly Reading[] = WAYS.map(({ id, label, mode, beside, style, side }) => ({
    id,
    label,
    make(colors, name) {
        const cast = castOf(colors);
        const isDark = mode?.(cast);
        const sides = [false, true].filter((is) => isDark === undefined || is === isDark);
        const paint = (is: boolean) => [is ? "dark" : "light", sideOf(cast, is, side(cast, is))];
        return {
            glint: "theme",
            version: 1,
            name,
            ...(isDark === undefined ? {} : { mode: isDark ? "dark" : "light" }),
            ...beside,
            style: { ...Object.fromEntries(sides.map(paint)), ...style(cast, isDark ?? false) },
        };
    },
}));
