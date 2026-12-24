// All colors of a look moved at once: each by as much as the eye bears of it, and those that say something hardly at
// all.

import {
    colorOf,
    colorsOf,
    eachOf,
    fillOf,
    isDark,
    type Lch,
    lchOf,
    middle,
    textOf,
    turned,
    wayRound,
} from "../color.ts";
import { glowing, legible, nearness, onWheel, printed, redrawn, repainted, sidesOf } from "../modes.ts";
import {
    type Palette,
    paletteOf,
    type Part,
    partOfDrawing,
    type Seen,
    SIGNS,
    styleOf,
    type Theme,
    withStyle,
} from "../theme.ts";
import { type Blend, clamp, type Look, type Shift } from "./bud.ts";
import { valueOf } from "./options.ts";

/** The colors that a side is told by. */
const MAIN = ["window", "sheet", "text", "accent", "folder"];

/** What is under text, what is written or drawn on it, and what stands out from it. */
const PAPERS = ["sheet", "panel", "card", "preview"];
const INKS = ["text", "quiet", "line", "patternColor"];
const ACCENTS = ["accent", "selection", "glow", "weatherColor", "folder"];

// What the eye bears of a color depends on which one it is. These tables have a number for every 30 degrees of hue.

/** How strong a ground can be. In the dark that is little for yellow and green, and in the light for green and cyan. */
const GROUNDS = {
    dark: [0.9, 0.75, 0.6, 0.45, 0.45, 0.6, 0.8, 1, 1.05, 1.15, 1.05, 0.95],
    light: [1, 1, 0.95, 0.85, 0.7, 0.6, 0.6, 0.75, 0.95, 1, 1, 1],
};

/** How strong an area can be before it outshines all others. A light one can be less so. */
const AREAS = [0.2, 0.19, 0.18, 0.17, 0.16, 0.15, 0.12, 0.12, 0.14, 0.17, 0.19, 0.2];

/** How much a light ground looks like sand when it is a little too dark. */
const SANDY = [0.1, 0.4, 0.8, 1, 0.9, 0.5, 0.1, 0, 0, 0, 0, 0];

/** What is known of a side when one of its colors is changed. */
interface ColorWay {
    isDarkSide: boolean;
    shift: Shift;
    /** How light the sheet is. */
    sheet: number;
    /** The hue of the grounds, or that of the accent where they have none. */
    ground: number;
    accent: number;
    /** Whether all signs are of one color. */
    isOne: boolean;
    /** Whether the files lie on the window itself. */
    isOpen: boolean;
}

/** Whether a turn makes other colors of all, and not only a little of the same ones. */
export const isFar = (turn: number): boolean => Math.abs(turn) > 25;

/** `look` with all its colors changed, on each side that has some. */
export function recolored({ theme, seen }: Look, shift: Shift, blend?: Blend | "none"): Theme {
    if (!blend && Object.values(shift).every((by) => by === 0)) return theme;
    return [false, true].reduce((made, isDarkSide) => {
        const named = paletteOf(theme, isDarkSide);
        if (!sidesOf(theme).includes(isDarkSide) && Object.keys(named).length === 0) return made;
        const all = seen[Number(isDarkSide)];
        const way = wayOf(theme, all, isDarkSide, shift);
        const colors: Palette = {};
        for (const key of new Set([...MAIN, ...Object.keys(named)])) {
            const fill = eachOf(all[key], (color) => colorOf(moved(key, lchOf(color), way)));
            if (named[key] || fill !== all[key]) colors[key] = fill;
        }
        if (blend) colors.window = blendedInto(colors.window ?? all.window, blend);
        return legible(repainted(made, isDarkSide, colors), isDarkSide);
    }, theme);
}

function wayOf(theme: Theme, all: Seen, isDarkSide: boolean, shift: Shift): ColorWay {
    const accent = lchOf(middle(all.accent)).h;
    const grounds = [...colorsOf(all.window), all.sheet].map(lchOf);
    const strongest = grounds.reduce((one, other) => (other.c > one.c ? other : one));
    const ground = strongest.c > 0.008 ? strongest.h : accent;
    const hasDark = grounds.some(({ l }) => l < 0.5);
    const turn = hasDark && isFar(shift.turn) ? wayRound(ground, notOlive(ground + shift.turn)) : shift.turn;
    const isWarmOlive = hasDark && nearness(ground + turn, 150, 50) > 0;
    const warmth = isWarmOlive ? Math.min(0, shift.warmth) : shift.warmth;
    const hues = SIGNS.map((name) => lchOf(all[name]).h);
    return {
        isDarkSide,
        shift: { ...shift, turn, warmth },
        sheet: lchOf(all.sheet).l,
        ground,
        accent,
        isOne: hues.every((h) => Math.abs(wayRound(h, hues[0])) < 25),
        isOpen: valueOf(theme, "sheet") === "open",
    };
}

/** A dark yellow is mud, as a warm green is. A dark ground is brown or green instead. */
function notOlive(h: number): number {
    const at = turned(h);
    if (at < 62 || at > 148) return at;
    return at < 105 ? 58 : 150;
}

function moved(key: string, color: Lch, way: ColorWay): Lch {
    if ((SIGNS as readonly string[]).includes(key)) return movedSign(color, way);
    if (INKS.includes(key)) return movedInk(key, color, way);
    const isBlock = ["head", "toolbar", "title"].includes(key) && color.c > 0.1;
    return ACCENTS.includes(key) || isBlock ? movedAccent(key, color, way) : movedGround(key, color, way);
}

/** Red stays red and green stays green, as they say something. They only lean a little to where all others go. */
function movedSign(color: Lch, { shift, isOne }: ColorWay): Lch {
    const turn = isOne ? shift.turn + shift.apart : clamp(0.12 * shift.turn, -9, 9);
    return { l: color.l, c: color.c * 2 ** (0.5 * shift.strength), h: color.h + turn };
}

function movedGround(key: string, color: Lch, way: ColorWay): Lch {
    const { shift, sheet } = way;
    const [isPaper, isNight] = [PAPERS.includes(key), color.l < 0.5];
    const to = groundHue(color, way);
    const h = shift.turn !== 0 && !isNight && color.c > 0.08 ? notLime(to) : to;
    // White has no room for a tint.
    const l = shift.tint > 0 ? Math.min(color.l, 0.985) : color.l;
    const c = groundStrength({ ...color, l }, h, isPaper, way);
    const tinted = warmed({ l, c, h }, shift.warmth * (isPaper ? 0.01 : 0.02));
    const under = color.l - sheet;
    // A dark window round light files stays as dark as it is, and a light one round dark files as light.
    if (Math.abs(under) > 0.4) return tinted;
    const by = isNight ? (shift.light > 0 ? 0.075 : 0.05) : isPaper && shift.light < 0 ? 0.02 : 0.05;
    const lit = l + by * shift.light + 0.7 * shift.contrast * under;
    if (isNight) return { ...tinted, l: clamp(lit, 0.11, Math.max(0.34, color.l)) };
    return clean({ ...tinted, l: clamp(lit, isPaper ? 0.93 : 0.8, 1) }, color);
}

/** Where the hue of a ground goes. A faint one stays near that of the window, as cream beside pink turns into rose. */
function groundHue({ c, h }: Lch, { shift, ground }: ColorWay): number {
    if (c < 0.008) return ground + shift.turn;
    const off = wayRound(ground, h);
    const near = c > 0.04 ? off : clamp(off, -30, 30);
    return ground + shift.turn + off + (near - off) * Math.min(1, Math.abs(shift.turn) / 60);
}

/** How strong a ground is with the hue `to`: as much so for the eye as it was, or more or less by the tint. */
function groundStrength({ l, c, h }: Lch, to: number, isPaper: boolean, { shift, isOpen }: ColorWay): number {
    const isNight = l < 0.5;
    const table = GROUNDS[isNight ? "dark" : "light"];
    const same = (c * onWheel(table, to)) / onWheel(table, h);
    const even = isFar(wayRound(h, to)) ? Math.min(same, 0.6 * onWheel(AREAS, to)) : same;
    const most = (isNight ? 0.28 * l : isPaper ? 0.03 : isOpen ? 0.05 : 0.075) * onWheel(table, to);
    const more = Math.max(0, shift.tint) * (isPaper && !isNight ? 0.008 : 0.018);
    return Math.min(even * 2 ** shift.tint + more, Math.max(even, most));
}

/** What was made of a light `color`: lighter and weaker where it would look more like sand than that one. */
function clean(made: Lch, color: Lch): Lch {
    const sand = ({ l, h }: Lch) => onWheel(SANDY, h) * (0.97 - l);
    const more = Math.max(0, sand(made) - sand(color));
    return { l: made.l + 0.8 * more, c: made.c * (1 - 2.5 * more), h: made.h };
}

function movedInk(key: string, color: Lch, { shift, isDarkSide, sheet }: ColorWay): Lch {
    const strong = { ...color, c: color.c * 2 ** (0.6 * shift.tint), h: color.h + shift.turn };
    const { c, h } = warmed(strong, 0.006 * shift.warmth);
    const reach = key === "text" ? (isDarkSide ? 0.99 : 0.12) - color.l : 0.25 * (color.l - sheet);
    const l = color.l + shift.contrast * (shift.contrast > 0 ? 0.7 * reach : 0.12 * (color.l - sheet));
    return { l, c: Math.min(c, Math.max(color.c, 0.05)), h };
}

function movedAccent(key: string, color: Lch, { shift, isDarkSide, accent }: ColorWay): Lch {
    const isNear = Math.abs(wayRound(color.h, accent)) < 40;
    const to = color.h + shift.turn + (isNear ? shift.apart : 0);
    const h = key !== "accent" && shift.turn !== 0 ? notLime(to) : to;
    if (color.c < 0.03) return { ...color, h };
    // The accent has to be read on paper. All others are areas, and yellow is a bright color there.
    const isRead = key === "accent" && !isDarkSide;
    const l = color.l + (isRead ? 0.6 * (printed(h) - printed(color.h)) : 0.85 * (glowing(h) - glowing(color.h)));
    const made = warmed({ l, c: color.c * 2 ** shift.strength, h }, 0.02 * shift.warmth);
    const isNew = key !== "accent" && isFar(wayRound(color.h, h));
    const most = isNew ? onWheel(AREAS, h) * (l > 0.8 ? 0.75 : 1) : 0.3;
    return { l, c: Math.min(made.c, most), h: l < 0.76 ? notMud(made.h) : made.h };
}

/** A strong yellow that isn't light is mud. It is orange or green instead. */
function notMud(h: number): number {
    const at = turned(h);
    if (at < 68 || at > 134) return at;
    return at < 98 ? 62 : 138;
}

/** An area in a yellow-green outshines all others. It is yellow or green instead. */
function notLime(h: number): number {
    const at = turned(h);
    if (at < 98 || at > 146) return at;
    return at < 116 ? 90 : 150;
}

/** A color with some orange in it, or with some blue where `warmth` is below 0. */
function warmed({ l, c, h }: Lch, warmth: number): Lch {
    if (warmth === 0) return { l, c, h };
    const [turn, warm] = [(h * Math.PI) / 180, (62 * Math.PI) / 180];
    const a = c * Math.cos(turn) + warmth * Math.cos(warm);
    const b = c * Math.sin(turn) + warmth * Math.sin(warm);
    return { l, c: Math.hypot(a, b), h: turned((Math.atan2(b, a) * 180) / Math.PI) };
}

/** A window that goes over into a second color, or one that no longer does. */
function blendedInto(window: string, blend: Blend | "none"): string {
    if (blend === "none") return middle(window);
    const { by, light, at } = blend;
    const { from } = fillOf(window);
    const { l, c, h } = lchOf(from);
    const isNight = isDark(from);
    const [least, most] = isNight ? [0.12, 0.34] : [0.84, 0.985];
    const goes = l + light > most || l + light < least ? -light : light;
    const isOlive = isNight && notOlive(h + by) !== turned(h + by);
    const strong = Math.max(1.25 * c, isNight ? 0.03 : 0.02);
    const second = { l: clamp(l + goes, least, most), c: strong, h: isOlive ? h - by : h + by };
    return textOf({ from, to: colorOf(isNight ? second : clean(second, { l, c, h })), at });
}

/** The colors in the theme's own drawings, which go round the wheel with all others. */
export function drawingsTurned(theme: Theme, turn: number, free: readonly Part[]): Theme {
    const { drawings } = styleOf(theme);
    if (!drawings || turn === 0) return theme;
    const all = Object.entries<string>(drawings).filter(([name]) => free.includes(partOfDrawing(name)));
    const made = redrawn(Object.fromEntries(all), (color) => movedPaint(color, turn));
    return withStyle(theme, { drawings: { ...drawings, ...made } });
}

/** A color of a drawing. What is strong gets as light as its new hue is, and the rest is there for light and shade. */
function movedPaint(color: string, turn: number): string {
    const { l, c, h } = lchOf(color);
    if (c < 0.02) return color;
    const to = l < 0.5 && c > 0.03 ? notOlive(h + turn) : h + turn;
    return colorOf({ l: l + clamp((c - 0.06) / 0.08, 0, 0.85) * (glowing(to) - glowing(h)), c, h: to });
}
