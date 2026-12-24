// Five colors become the colors of one side of a theme. Each of the five has something that it is for, and a few wishes
// say how colorful the grounds are and how far they stand from each other. Whatever comes out, all of it can be read.

import {
    colorOf,
    colorsOf,
    distance,
    isDark as isDarkColor,
    type Lch,
    lchOf,
    mixed,
    readable,
    strongest,
    textOf,
    turned,
    wayRound,
} from "./color.ts";
import { brightest, strengthOf, withStrength } from "./harmony.ts";
import { type Palette, type Seen, SIGNS } from "./theme.ts";

/** What the five handles are for, in their order. The last two go into gradients, glow, patterns and signs. */
export const ROLES: readonly { id: "ground" | "accent" | "folders" | "second" | "third"; label: string }[] = [
    { id: "ground", label: "Background" },
    { id: "accent", label: "Accent" },
    { id: "folders", label: "Folders" },
    { id: "second", label: "Second color" },
    { id: "third", label: "Third color" },
];

/** What a palette should be like. All but the side goes from 0 to 100. */
export interface Wish {
    isDark: boolean;
    /** How much color the grounds have: 0 is gray, and at 100 they are bold and the sidebar has a color of its own. */
    tint: number;
    /** How far the parts of the window stand from each other in light. */
    depth: number;
    /** How much of a second color the grounds have: 0 is none. */
    blend: number;
}

/** The wish to begin with, on both sides. */
export const USUAL: Omit<Wish, "isDark"> = { tint: 40, depth: 50, blend: 0 };

/** A character that a whole palette can have. What its wish doesn't name stays as it is. */
export interface Kind {
    id: string;
    label: string;
    wish: Partial<Wish>;
}

/** The characters to choose from, from the calmest to the boldest. Some are only for the dark or only for the light. */
export const KINDS: readonly Kind[] = [
    { id: "gray", label: "Soft gray", wish: { tint: 8, depth: 25, blend: 0 } },
    { id: "ink", label: "Ink", wish: { tint: 0, depth: 100, blend: 0 } },
    { id: "paper", label: "Paper", wish: { isDark: false, tint: 56, depth: 12, blend: 0 } },
    { id: "night", label: "Night", wish: { isDark: true, tint: 48, depth: 80, blend: 0 } },
    { id: "pastel", label: "Pastel", wish: { isDark: false, tint: 66, depth: 55, blend: 40 } },
    { id: "dusk", label: "Dusk", wish: { isDark: true, tint: 62, depth: 45, blend: 100 } },
    { id: "deep", label: "Deep color", wish: { tint: 70, depth: 20, blend: 0 } },
    { id: "bold", label: "Bold", wish: { tint: 100, depth: 60, blend: 0 } },
];

/** What is otherwise on the two sides. */
interface Side {
    /** How strong the colors of these are at most. */
    strong: { window: number; second: number; sidebar: number; selection: number; head: number; glow: number };
    /** How light these are, made of a color of a middle light. */
    light: { glow: number; pattern: number; weather: number };
    /** How light a ground is at least and at most, so that there are texts for it. */
    grounds: readonly [least: number, most: number];
    /** How well the accent can be read on the grounds. */
    accent: number;
}

const DARK: Side = {
    strong: { window: 0.14, second: 0.075, sidebar: 0.07, selection: 0.11, head: 0.18, glow: 0.17 },
    light: { glow: 0.62, pattern: 0.8, weather: 0.86 },
    grounds: [0.05, 0.37],
    accent: 4.5,
};

const LIGHT: Side = {
    strong: { window: 0.125, second: 0.05, sidebar: 0.06, selection: 0.08, head: 0.15, glow: 0.13 },
    light: { glow: 0.86, pattern: 0.5, weather: 0.7 },
    grounds: [0.78, 1],
    accent: 3.8,
};

const sideFor = (isDark: boolean): Side => (isDark ? DARK : LIGHT);

/** A part made of a color of this light is as light as it usually is. */
const MIDDLE = 0.6;

/** How much lighter what is made of white is than what is made of black. */
const SWAY = 0.2;

const clamp = (value: number, least = 0, most = 1): number => Math.min(most, Math.max(least, value));

/** The number that is so far, from 0 to 1, on the way from one to another. */
const between = (from: number, to: number, far: number): number => from + (to - from) * far;

/** 0 up to `from` and 1 after `to`, with a soft way between them. */
function rise(value: number, from: number, to: number): number {
    const part = clamp((value - from) / (to - from));
    return part * part * (3 - 2 * part);
}

/** How near two places on the wheel are: 1 where they are the same, and 0 where they are `wide` or more apart. */
const near = (h: number, at: number, wide: number): number => rise(wide - Math.abs(wayRound(at, h)), 0, wide);

/** Where a yellow becomes olive as it gets darker, and how far round it that is so. */
const OLIVE = 109;
const AROUND = 45;

/** How much a yellow of the light `l` is a dark one: from 0 for a pale one to 1. */
const shade = (l: number): number => clamp((0.97 - l) / 0.2);

/** The place on the wheel for a color of the light `l`. A dark yellow is moved away from olive, to bronze or to moss. */
function shaded(h: number, l: number): number {
    const way = wayRound(OLIVE, h);
    if (Math.abs(way) >= AROUND) return h;
    return turned(h + 28 * Math.tanh(way / 8) * (1 - Math.abs(way) / AROUND) * shade(l));
}

/** A color so light and so strong, but weaker than the strongest that a screen has there, and much so for a mustard. */
function paint(l: number, c: number, h: number): string {
    const place = shaded(h, l);
    const calm = 1 - 0.5 * near(place, 102, 28) * shade(l);
    return colorOf({ l, c: Math.min(c, strongest(l, place) * 0.92) * calm, h: place });
}

/** How light a ground of this color is: white has no color at all, and so it gets darker for one. */
export function roomFor({ l, c, h }: Lch): number {
    let room = l;
    while (room > 0.9 && strongest(room, h, 1.1 * c) < 1.09 * c) room -= 0.004;
    return room;
}

const groundIn = (l: number, c: number, h: number): string => paint(roomFor({ l, c, h }), c, h);

/** `color`, only as much lighter or darker as it has to be to be read on all of `on`. */
function legible(color: Lch, on: readonly string[], least: number): string {
    const found = readable(colorOf(color), on, least);
    const { l } = lchOf(found);
    const darker = clamp((color.l - l) / 0.08);
    if (darker === 0) return found;
    const h = color.h + wayRound(color.h, shaded(color.h, l)) * darker;
    return readable(colorOf({ l, c: color.c * between(1, 1.15, darker), h }), on, least);
}

/** How much of a color is seen in what is made of it: nothing of a gray, and soon much. */
const vivid = (color: Lch): number => strengthOf(color) ** 0.4;

/** How strong a color has to be to look as strong as others do: more for a pale yellow, and less for green and aqua. */
function even(h: number, isDark: boolean): number {
    if (isDark) return 1 - 0.2 * near(h, 150, 60);
    return 1 + 0.3 * near(h, 98, 40) - 0.3 * near(h, 175, 65) - 0.12 * near(h, 200, 35);
}

/** How strong a large part is on a ground of another color. One from across the wheel is calmer, but for a yellow. */
function beside(ground: Lch, color: Lch): number {
    const across = rise(Math.abs(wayRound(ground.h, color.h)), 40, 170);
    return 1 - 0.4 * across * vivid(ground) * (1 - near(color.h, 92, 45));
}

/**
 * What is so far on the way from a ground to a block of another color. It is soon a pale one of the block's color, as the
 * gray that is between two opposite colors looks dirty.
 */
function towards(ground: string, block: string, far: number): string {
    const [from, to] = [lchOf(ground), lchOf(block)];
    const alike = Math.max(0, Math.cos((wayRound(from.h, to.h) * Math.PI) / 180));
    const c = to.c * far + from.c * alike * (1 - far);
    return mixed(ground, colorOf({ l: between(from.l, to.l, far), c, h: to.h }), rise(far, 0, 0.5));
}

/** The two ends of a part. Where they are the same, it is of one color. */
type Ends = readonly [from: string, to: string];

/** What all the rest stands on. */
interface Grounds {
    window: Ends;
    sidebar: Ends;
    sheet: string;
    panel: string;
    card: string;
    line: string;
}

/** How light a part is that is made of a color: about as light as usual, and lighter or darker as the color is. */
const lit = (usual: number, { l }: Lch): number => usual + (l - MIDDLE) * SWAY;

/** How light the grounds are. Where they are bold, the window has the light that its color is the best in. */
function lightsOf(ground: Lch, third: Lch, { isDark, tint, depth }: Wish) {
    const [bold, deep, { grounds }] = [rise(tint, 50, 100), depth / 100, sideFor(isDark)];
    const at = (calm: number, loud: number, color = ground) => {
        return clamp(between(lit(calm, ground), lit(loud, color), bold), ...grounds);
    };
    if (isDark) {
        return {
            window: at(0.23 - 0.12 * deep, 0.315 + 0.02 * deep),
            sidebar: at(0.23 - 0.12 * deep, 0.315 - 0.06 * deep, third),
            sheet: at(0.23 + 0.01 * deep, 0.315 - 0.14 * deep),
            panel: at(0.245 + 0.09 * deep, 0.33 - 0.05 * deep),
        };
    }
    const best = 0.895 + 0.18 * (brightest(ground.h) - 0.7);
    return {
        window: at(0.975 - 0.08 * deep, best - 0.08 * deep),
        sidebar: at(0.975 - 0.08 * deep, 0.895 + 0.02 * deep, third),
        sheet: at(0.975 + 0.025 * deep, between(best, 0.985, Math.sqrt(deep))),
        panel: at(0.985 + 0.025 * deep, between(best + 0.01, 1, Math.sqrt(deep))),
    };
}

/** How strong the window and the sheets are. A sheet is the calmer one, unless nothing stands out from the other. */
function strengthsOf(ground: Lch, { isDark, tint, depth }: Wish): { window: number; sheet: number } {
    const [part, deep] = [tint / 100, depth / 100];
    const all = vivid(ground) * even(ground.h, isDark);
    const window = isDark
        ? DARK.strong.window * part ** 1.5 * all
        : LIGHT.strong.window * part ** 1.6 * between(0.75, 1.25, deep) * all;
    const calm = isDark ? window * between(0.45, 0.3, rise(tint, 50, 100)) : Math.min(window * 0.25, 0.022 * all);
    return { window, sheet: between(calm, window, (1 - deep) ** 3) };
}

/** The grounds that these colors make. */
function groundsOf([ground, , , second, third]: readonly Lch[], wish: Wish): Grounds {
    const { isDark } = wish;
    const [side, blend] = [sideFor(isDark), wish.blend / 100];
    const [l, c] = [lightsOf(ground, third, wish), strengthsOf(ground, wish)];
    const window = groundIn(l.window, c.window, ground.h);
    const least = side.strong.second * vivid(second) * even(second.h, isDark);
    const other = Math.max(strengthsOf(second, wish).window * 1.2, least);
    const otherLight = clamp(lit(l.window + (isDark ? 0.07 : -0.01), second), ...side.grounds);
    const ends: Ends = [window, towards(window, groundIn(otherLight, other, second.h), blend)];
    const own = (color: Lch) => {
        const c = side.strong.sidebar * vivid(color) * even(color.h, isDark) * beside(ground, color);
        return paint(l.sidebar, c, color.h);
    };
    const isOwn = rise(wish.tint, 70, 86);
    const sheet = (l: number) => {
        return towards(groundIn(l, c.sheet, ground.h), groundIn(l, c.sheet, second.h), 0.85 * blend);
    };
    const [lighter, stronger] = isDark ? [0.11, 1.3] : [-0.085, 1.6];
    return {
        window: ends,
        sidebar: [towards(ends[0], own(third), isOwn), towards(ends[1], mixed(own(third), own(second), blend), isOwn)],
        sheet: sheet(l.sheet),
        panel: sheet(l.panel),
        card: sheet(isDark ? l.sheet + 0.03 : l.panel),
        line: readable(paint(l.sheet + lighter, c.sheet * stronger, ground.h), [sheet(l.sheet)], 1.25),
    };
}

/** How much the head is a block of its own: it is one only where all is bold. */
const headIn = ({ tint }: Wish): number => rise(tint, 85, 98);

/** The one of `others` that goes with `color` on one ground: another color, but not one from across the wheel. */
function partnerOf(color: Lch, others: readonly Lch[]): Lch {
    const isPartner = (way: number) => way >= 12 && way <= 110;
    return others.find(({ h }) => isPartner(Math.abs(wayRound(color.h, h)))) ?? { ...color, l: color.l + 0.1 };
}

/** A part as a theme writes it, with the way that it goes. */
const written = ([from, to]: Ends, at: number): string => textOf({ from, to, at });

/** What there is on the grounds, without the signs. */
function partsOf(five: readonly Lch[], wish: Wish, { window, sidebar, sheet, panel, card }: Grounds): Palette {
    const [ground, accent, folders, second, third] = five;
    const { isDark } = wish;
    const side = sideFor(isDark);
    const { strong, light } = side;
    const [tint, depth, blend] = [wish.tint / 100, wish.depth / 100, wish.blend / 100];
    const partner = partnerOf(accent, [second, third, folders, ground]);
    const ends = (of: (color: Lch) => string): Ends => [of(accent), mixed(of(accent), of(partner), blend)];
    const selection = ends((color) => {
        const c = strong.selection * between(0.75, 1.1, tint) * vivid(color) * beside(ground, color);
        const l = isDark ? Math.min(lchOf(sheet).l + between(0.1, 0.16, tint), 0.45) : between(0.91, 0.86, tint);
        return paint(l, c, color.h);
    });
    const grounds = [...window, ...sidebar, sheet, panel, card];
    const ink = 0.05 * Math.sqrt(tint) * vivid(ground);
    const words = isDark
        ? paint(between(0.93, 0.97, depth), (0.008 + 0.012 * tint) * vivid(accent), accent.h)
        : paint(between(0.29, 0.2, depth), ink, ground.h);
    const text = readable(words, grounds, 7);
    const quiet = readable(paint(isDark ? 0.76 : 0.5, ink, ground.h), grounds, 4.6);
    const head = ends((color) => {
        const c = strong.head * vivid(color) * even(color.h, isDark) * beside(ground, color);
        const l = isDark ? 0.62 : clamp(between(0.78, brightest(color.h), 0.5), 0.74, 0.88);
        return towards(sheet, legible({ l: lit(l, color), c, h: color.h }, [text], 4.6), headIn(wish));
    });
    const glow = (color: Lch) => paint(lit(light.glow, color), strong.glow * vivid(color), color.h);
    return {
        ...(headIn(wish) > 0 ? { head: written(head, 90) } : {}),
        text,
        quiet: readable(quiet, selection, 3.1),
        accent: written(
            ends((color) => legible(color, [...window, sheet, panel], side.accent)),
            90,
        ),
        selection: written(selection, 90),
        folder: legible(folders, [sheet, card], 1.55),
        glow: written([glow(third), glow(second)], 180),
        patternColor: paint(lit(light.pattern, second), 0.12 * vivid(second), second.h),
        weatherColor: paint(lit(light.weather, third), 0.1 * vivid(third), third.h),
    };
}

/** A sign's place on the wheel, and how light and how strong it is on a dark side and on a light one. */
type Sign = readonly [h: number, dark: readonly [l: number, c: number], light: readonly [l: number, c: number]];

/** Each sign as it is by itself. */
const OWN: Readonly<Record<(typeof SIGNS)[number], Sign>> = {
    red: [25, [0.69, 0.165], [0.57, 0.18]],
    orange: [55, [0.75, 0.145], [0.65, 0.15]],
    yellow: [88, [0.83, 0.14], [0.69, 0.135]],
    green: [150, [0.76, 0.14], [0.6, 0.13]],
    teal: [188, [0.77, 0.1], [0.59, 0.09]],
    blue: [254, [0.71, 0.125], [0.55, 0.14]],
    purple: [300, [0.71, 0.14], [0.54, 0.16]],
    pink: [354, [0.74, 0.14], [0.59, 0.165]],
};

/** The signs as one family with the five: about as light and as strong as those are, and each a little nearer to them. */
function signsOf(five: readonly Lch[], on: readonly string[], isDark: boolean): Palette {
    const others = five.slice(1);
    const mean = (of: (color: Lch) => number) => others.reduce((sum, color) => sum + of(color), 0) / others.length;
    const [times, lighter] = [0.5 + 0.65 * mean(strengthOf), 0.3 * (mean(({ l }) => l) - 0.7)];
    const signs = SIGNS.map((name) => {
        const [h, dark, light] = OWN[name];
        const [l, c] = isDark ? dark : light;
        const pull = others.reduce((sum, color) => sum + wayRound(h, color.h) * near(color.h, h, 45) * 0.4, 0);
        return [name, readable(colorOf({ l: l + lighter, c: c * times, h: h + clamp(pull, -9, 9) }), on, 3.1)];
    });
    return Object.fromEntries(signs);
}

/** The colors of one side, made of five. A part that isn't there is as what it lies on, such as a sidebar or a head. */
export function paletteFrom(five: readonly Lch[], wish: Wish): Palette {
    const grounds = groundsOf(five, wish);
    const { window, sidebar, sheet, panel, card, line } = grounds;
    const isOwn = distance(sidebar[0], window[0]) > 0.012;
    return {
        window: written(window, 200),
        ...(isOwn ? { sidebar: written(sidebar, 200) } : {}),
        sheet,
        panel,
        card,
        line,
        ...partsOf(five, wish, grounds),
        ...signsOf(five, [sheet, panel], wish.isDark),
    };
}

/** From this distance on, two grounds of a look are two colors. */
const APART = 0.05;

const endsOf = (fill: string): Ends => [colorsOf(fill)[0], colorsOf(fill).at(-1) ?? fill];

/** Whether a window has so much color that the sidebar is as bold as that is. */
const isBold = (window: Lch): boolean => window.c > 0.06;

/** Whether a look has a head with a color of its own. */
const hasHead = (seen: Seen): boolean => distance(endsOf(seen.head)[0], seen.sheet) > APART;

/** What the window and the sidebar of a look are made of: such a light that they come out as light as they are. */
function makersOf(seen: Seen): [window: Lch, sidebar: Lch] {
    const [window, sidebar] = [seen.window, seen.sidebar].map((fill) => lchOf(endsOf(fill)[0]));
    const isDark = isDarkColor(seen.sheet);
    const depth = 100 * clamp(Math.abs(lchOf(seen.sheet).l - window.l) / (isDark ? 0.13 : 0.105));
    const usual = (tint: number) => {
        const color = { ...window, l: MIDDLE };
        return lightsOf(color, color, { isDark, tint, depth, blend: 0 });
    };
    const maker = (ground: Lch, light: number) => {
        return withStrength(clamp(MIDDLE + (ground.l - light) / SWAY, 0.25, 0.9), ground.h, strengthOf(ground));
    };
    const tint = isBold(window) ? (hasHead(seen) ? 100 : 85) : 0;
    return [maker(window, usual(tint).window), maker(sidebar, usual(100).sidebar)];
}

/** The parts of a look that can be blocks of a color that nothing else in it has. */
const BLOCKS = ["sheet", "head", "title", "toolbar", "selection"];

/** Whether two colors are in the same place on the wheel, or nearly. */
const isNear = (one: Lch, other: Lch): boolean => Math.abs(wayRound(one.h, other.h)) < 30;

/** The five colors that a look has already. Where it has fewer than that, its signs are the others. */
export function fiveOf(seen: Seen): Lch[] {
    const [window, windowTo] = endsOf(seen.window).map(lchOf);
    const [accent, accentTo] = endsOf(seen.accent).map(lchOf);
    const [glow, glowTo] = endsOf(seen.glow).map(lchOf);
    const folders = lchOf(seen.folder);
    const away = ({ h }: Lch) => Math.abs(wayRound(accent.h, h));
    const signs = SIGNS.map((name) => lchOf(seen[name])).sort((one, other) => away(one) - away(other));
    const another = (all: readonly Lch[], than: readonly Lch[]) => {
        const isOther = ({ c, h }: Lch) => c > 0.03 && than.every((one) => Math.abs(wayRound(one.h, h)) > 14);
        return all.find(isOther) ?? accent;
    };
    const [maker, sidebar] = makersOf(seen);
    // A gray window takes the accent's place on the wheel, so that there is a color as soon as one is wished for.
    const [h, strength] = window.c < 0.004 ? [accent.h, 0] : [window.h, strengthOf(maker)];
    const ground = withStrength(maker.l, h, Math.max(0.35, strength));
    const blocks = BLOCKS.map((name) => lchOf(endsOf(seen[name])[0])).filter((color) => !isNear(color, window));
    const around = distance(...endsOf(seen.window)) > APART ? [windowTo] : [];
    const second = another([accentTo, ...around, glowTo, ...blocks, ...signs], [accent, folders]);
    const hasSidebar = distance(endsOf(seen.sidebar)[0], endsOf(seen.window)[0]) > APART;
    if (hasSidebar) return [ground, accent, folders, second, sidebar];
    const third = isBold(window) ? ground : another([glow, ...blocks, ...signs], [accent, folders, second]);
    return [ground, accent, folders, second, third];
}

/** The wish that comes the nearest to a look, so that what is changed first changes only that. */
export function wishOf(seen: Seen, isDark: boolean): Wish {
    const five = fiveOf(seen);
    const [window, sidebar, accent] = [seen.window, seen.sidebar, seen.accent].map(endsOf);
    const off = (wish: Wish) => {
        const made = groundsOf(five, wish);
        const sheets = 3 * distance(made.sheet, seen.sheet) + distance(made.panel, seen.panel);
        // A blend is seen in the accent too, and a head only where all is bold.
        const blend = accent[0] === accent[1] ? 0.0015 * wish.blend : 0;
        const rest = sheets + blend + (hasHead(seen) ? 0 : 0.3 * headIn(wish));
        // No wish has a dark window round light sheets, or a light one round dark sheets.
        if (isDarkColor(window[0]) !== isDark) return rest;
        const ends = [0, 1].map((at) => {
            return 1.5 * distance(made.window[at], window[at]) + distance(made.sidebar[at], sidebar[at]);
        });
        return rest + ends[0] + ends[1];
    };
    const about = (value: number, step: number) => [value, clamp(value - step, 0, 100), clamp(value + step, 0, 100)];
    const start: Wish = { isDark, ...USUAL };
    return [40, 20, 10, 5].reduce((from, step) => {
        const blends = window[0] === window[1] ? [0] : about(from.blend, step);
        const wishes = about(from.tint, step).flatMap((tint) => {
            return about(from.depth, step).flatMap((depth) => blends.map((blend) => ({ isDark, tint, depth, blend })));
        });
        const all = wishes.map((wish) => ({ wish, far: off(wish) }));
        return all.reduce((best, one) => (one.far < best.far ? one : best)).wish;
    }, start);
}
