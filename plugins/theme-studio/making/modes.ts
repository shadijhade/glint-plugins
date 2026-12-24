// The other side of a theme: a dark look for one that was made for the light, and a light one for the dark. Ink and
// paper trade places in it: the grounds get what was the color of the words, and the words that of the grounds.

import {
    colorOf,
    colorsOf,
    contrast,
    distance,
    fillOf,
    isDark,
    type Lch,
    lchOf,
    middle,
    mixed,
    readable,
    strongest,
    textOf,
    turned,
    wayRound,
} from "./color.ts";
import {
    type Palette,
    paletteOf,
    type Seen,
    sideOf,
    SIGNS,
    styleOf,
    type Theme,
    withColors,
    withStyle,
} from "./theme.ts";

/** What kind of color it is, without how light. */
type Tint = Pick<Lch, "c" | "h">;

/** The side there is, and what its sheet and its words become on the one that is made. */
interface Way {
    toDark: boolean;
    /** Whether all signs are of one color, as on an old terminal. */
    isFamily: boolean;
    sheet: Lch;
    text: Lch;
    /** The sheet or the window, whichever has more color. */
    ground: Lch;
    newSheet: Lch;
    newText: Lch;
}

/** What becomes of a `color` that is all or one end of a fill with this `middle`. */
type Maker = (color: Lch, way: Way, middle: string, isSecond: boolean) => Lch;

/** The colors that a side has where nobody names one, and from which Glint works out the others. */
const USUAL: Readonly<Record<"light" | "dark", Palette>> = {
    light: {
        window: "#f3f3f4",
        sheet: "#ffffff",
        text: "#17171c",
        accent: "#db2979",
        folder: "#f59e0b",
        red: "#ef4444",
        orange: "#f97316",
        yellow: "#eab308",
        green: "#10b981",
        teal: "#0d9488",
        blue: "#2563eb",
        purple: "#8b5cf6",
        pink: "#ec4899",
    },
    dark: {
        window: "#121214",
        sheet: "#1a1a1e",
        text: "#f2f2f5",
        accent: "#ec4699",
        folder: "#f59e0b",
        red: "#ef4444",
        orange: "#f97316",
        yellow: "#eab308",
        green: "#10b981",
        teal: "#2dd4bf",
        blue: "#60a5fa",
        purple: "#8b5cf6",
        pink: "#ec4899",
    },
};

/** How light a color is where it glows in the dark, for every 30 degrees of the wheel. */
const GLOWS = [0.69, 0.67, 0.76, 0.84, 0.84, 0.79, 0.8, 0.8, 0.75, 0.7, 0.68, 0.68];

const clamp = (value: number, least: number, most: number): number => Math.min(most, Math.max(least, value));

/** The sides that a theme is seen on: whether each of them is the dark one. */
export const sidesOf = ({ mode }: Theme): readonly boolean[] =>
    mode === "light" ? [false] : mode === "dark" ? [true] : [false, true];

/** 1 for a hue that is `at`, less for one beside it, and 0 for those that are more than `within` away. */
export const nearness = (h: number, at: number, within: number): number =>
    Math.max(0, 1 - Math.abs(wayRound(h, at)) / within);

/** What `table` has for the hue `h`. Its numbers are for hues that are as far from each other all round the wheel. */
export function onWheel(table: readonly number[], h: number): number {
    const at = (turned(h) * table.length) / 360;
    const [one, next] = [table[Math.floor(at)], table[(Math.floor(at) + 1) % table.length]];
    return one + (next - one) * (at % 1);
}

/** How light a color of the hue `h` is where it glows in the dark. */
export const glowing = (h: number): number => onWheel(GLOWS, h);

/** How light a color of the hue `h` is where it is plain to see on paper. */
export const printed = (h: number): number => 0.24 + 0.47 * glowing(h);

/** All colors of a side that names these `colors`, near enough to what Glint makes of them. */
export function wholeOf(colors: Palette, isDarkSide: boolean): Seen {
    const usual = USUAL[isDarkSide ? "dark" : "light"];
    const window = colors.window ?? colors.sheet ?? usual.window;
    const goesOn = colors.window && isDark(middle(window)) === isDarkSide;
    const sheet = colors.sheet ?? (goesOn ? mixed(middle(window), "#ffffff", isDarkSide ? 0.04 : 0.6) : usual.sheet);
    const panel = colors.panel ?? mixed(sheet, "#ffffff", isDarkSide ? 0.05 : 0.5);
    const { text, accent } = { ...usual, ...colors };
    return {
        ...usual,
        title: window,
        sidebar: window,
        preview: sheet,
        head: sheet,
        toolbar: panel,
        card: isDarkSide ? mixed(sheet, text, 0.03) : sheet,
        quiet: mixed(text, sheet, 0.36),
        line: mixed(sheet, text, 0.11),
        selection: accent,
        glow: accent,
        patternColor: text,
        weatherColor: accent,
        ...colors,
        window,
        sheet,
        panel,
    };
}

/** `theme` with grounds that are light or dark enough on one side of it, and with all that is on them plain to read. */
export function legible(theme: Theme, isDarkSide: boolean): Theme {
    const colors = paletteOf(theme, isDarkSide);
    // The second color of an accent is only a part of a bar. Nothing is written in it.
    const change = (key: string, on: readonly string[], least: number, second = least) => {
        if (!colors[key]) return;
        const { from, to, at } = fillOf(colors[key]);
        colors[key] = textOf({ from: readable(from, on, least), to: to && readable(to, on, second), at });
    };
    const endOf = (isDarkGround: boolean) => [isDarkGround ? "#ffffff" : "#000000"];
    for (const key of ["sheet", "panel"]) change(key, endOf(isDarkSide), 9.2);
    if (colors.window) change("window", endOf(isDark(middle(colors.window))), 9.2);
    const whole = wholeOf(colors, isDarkSide);
    // What is on a block of another kind has a color that Glint works out.
    const own = (keys: readonly string[]) => {
        const found = new Set(keys.flatMap((key) => colorsOf(whole[key])));
        return [...found].filter((color) => isDark(color) === isDarkSide);
    };
    const [all, files] = [own(PAPERS), own(underFiles(theme))];
    change("text", [...all, ...files], 7);
    change("quiet", [...all, ...files], 4.5);
    change("accent", own(["sheet", "panel"]), 4.5, 3);
    for (const key of ["folder", ...SIGNS]) {
        if (files.some((ground) => isWeaker(key, ground, isDarkSide))) colors[key] ??= whole[key];
        change(key, files, key === "folder" ? 1.7 : 3);
    }
    return withColors(theme, isDarkSide, colors);
}

/** Whether a sign as Glint has it is harder to see on `ground` than on Glint's own sheet, for which it was chosen. */
function isWeaker(key: string, ground: string, isDarkSide: boolean): boolean {
    const usual = USUAL[isDarkSide ? "dark" : "light"];
    return contrast(usual[key], ground) < Math.min(3, 0.8 * contrast(usual[key], usual.sheet));
}

/** What words are on, beside cards. The color of those is also the wood of shelves. */
const PAPERS = ["sheet", "panel", "window", "title", "sidebar", "preview"];

/** The names of the colors that the files lie on. */
export function underFiles(theme: Theme): string[] {
    const { rows, sheet } = styleOf(theme);
    if (rows === "cards") return ["card"];
    return sheet === "open" ? ["sheet", "window"] : ["sheet"];
}

function wayOf(colors: Palette, seen: Seen, toDark: boolean): Way {
    const [sheet, text] = [lchOf(seen.sheet), lchOf(seen.text)];
    const around = colorsOf(seen.window).filter((color) => isDark(color) !== toDark);
    const ground = around.map(lchOf).reduce((one, other) => (other.c > one.c ? other : one), sheet);
    const hues = SIGNS.flatMap((name) => (colors[name] ? lchOf(colors[name]).h : []));
    const isFamily = hues.length > 3 && hues.every((h) => Math.abs(wayRound(h, hues[0])) < 25);
    const made = toDark ? night(sheet, text, ground) : day(sheet, text, ground);
    if (toDark && isFamily) made.newText = { ...made.newText, h: text.h, c: 1.8 * text.c };
    return { toDark, isFamily, sheet, text, ground, ...made };
}

/** The dark sheet is as the ink was, or as the paper where the ink had no color. The words are as the paper was. */
function night(sheet: Lch, text: Lch, ground: Lch): Pick<Way, "newSheet" | "newText"> {
    const l = clamp(0.095 + 0.5 * text.l, 0.15, 0.3);
    // Black ink is there on purpose, and a dark gray one because nobody thought of it.
    const [own, lent] = [0.9 * text.c, 0.8 * ground.c * clamp((text.l - 0.08) / 0.12, 0, 1)];
    const hasOwn = own >= 0.5 * lent;
    const tint: Tint = { h: hasOwn ? text.h : ground.h, c: hasOwn ? Math.min(own, 0.28 * l) : Math.min(lent, 0.2 * l) };
    const paper = sheet.c < 0.008 ? ground : sheet;
    const words: Tint = paper.c < 0.006 ? { h: text.h, c: 0.25 * text.c } : { h: paper.h, c: Math.min(paper.c, 0.036) };
    return { newSheet: { l, ...browned(tint) }, newText: { l: 0.975 - 0.12 * text.l, ...words } };
}

/** The light sheet is as the words were, or as the ground if that was a plain color. The ink is as the ground was. */
function day(sheet: Lch, text: Lch, ground: Lch): Pick<Way, "newSheet" | "newText"> {
    const isPlain = ground.c > 0.07 || text.c < 0.006;
    const paper: Tint = isPlain
        ? { h: ground.h, c: Math.min(0.3 * ground.c, 0.03) }
        : { h: text.h, c: Math.min(0.7 * text.c, 0.024) };
    const ink: Tint = ground.c < 0.006 ? { h: text.h, c: 0.6 * text.c } : { h: ground.h, c: 1.3 * ground.c };
    return {
        newSheet: { l: 1 - 0.09 * sheet.l - 0.75 * Math.min(paper.c, 0.02), ...paper },
        newText: { l: 0.18 + 0.4 * sheet.l, h: ink.h, c: Math.min(ink.c, 0.09) },
    };
}

/** A dark yellow is mud, and so it goes toward brown. */
const browned = ({ c, h }: Tint): Tint => (h > 62 && h < 118 ? { c: 0.8 * c, h: 58 + 0.15 * (h - 62) } : { c, h });

/** As light as `l`, and as strong as it was: what had all the strength it could have has it again. */
function relit(color: Lch, l: number, h = color.h): Lch {
    if (color.c < 0.02) return { l, c: color.c, h };
    const full = color.c / strongest(color.l, color.h);
    return { l, c: Math.max(color.c, 0.9 * full ** 2 * strongest(l, h)), h };
}

function groundOf(color: Lch, way: Way, middle: string): Lch {
    const { toDark, sheet, ground, newSheet } = way;
    const whole = lchOf(middle);
    // A dark window round light files stays dark, and what is a plain block of color stays that.
    if (isDark(middle) === toDark) {
        return { ...color, l: color.l - (toDark && whole.c < 0.1 ? Math.max(0, whole.l - newSheet.l + 0.02) : 0) };
    }
    if (!toDark && whole.c > 0.13 && whole.l > 0.4) return color;
    const isOther = whole.c > 0.03 && Math.abs(wayRound(whole.h, ground.h)) > 50;
    if (whole.c > 0.075 || isOther) return toDark ? deep(color) : pale(color);
    const under = sheet.l - color.l;
    const down = toDark ? clamp(0.6 * under, -0.05, 0.06) : clamp(1.3 * under + 0.02, -0.015, 0.08);
    return { ...newSheet, l: newSheet.l - down, c: toDark ? newSheet.c : 1.6 * newSheet.c };
}

const deep = ({ c, h }: Lch): Lch => ({ l: 0.26 + 0.4 * Math.min(c, 0.1), c: 0.85 * c, h });
const pale = ({ c, h }: Lch): Lch => ({ l: Math.max(0.82, 0.95 - 1.1 * c), c: Math.min(1.1 * c, 0.11), h });

function panel(color: Lch, { toDark, sheet, newSheet }: Way): Lch {
    if (!toDark) return { ...newSheet, l: Math.min(1, newSheet.l + 0.018), c: 0.6 * newSheet.c };
    return { ...newSheet, l: newSheet.l + clamp(1.2 * (color.l - sheet.l), 0.035, 0.05), c: 1.1 * newSheet.c };
}

/** What has a color of its own keeps it. Black stays black, white becomes ink, and what is near the sheet stays so. */
function block(color: Lch, { toDark, sheet, newSheet, newText }: Way, middle: string): Lch {
    const { l, c } = lchOf(middle);
    if (c > 0.1 || (c > 0.05 && l > 0.3 && l < 0.85)) return color;
    if (toDark && isDark(middle)) return { ...color, l: Math.min(color.l, newSheet.l - 0.07) };
    if (!toDark && (!isDark(middle) || l < sheet.l - 0.08)) return newText;
    return { ...color, l: toDark ? clamp(1.26 - color.l, newSheet.l, 0.5) : clamp(1.26 - color.l, 0.75, 0.99) };
}

function card({ l, c, h }: Lch, { toDark, newSheet }: Way): Lch {
    if (c > 0.05) return { l: toDark ? 0.1 + 0.55 * l : clamp((l - 0.1) / 0.55, 0.5, 0.85), c, h };
    return { ...newSheet, l: toDark ? newSheet.l + 0.05 : Math.min(1, newSheet.l + 0.02) };
}

/** What is between the sheet and the words is as near to each as it was. */
function between(color: Lch, { sheet, text, newSheet, newText }: Way): Lch {
    const far = clamp((color.l - sheet.l) / (text.l - sheet.l), 0, 1);
    return { ...color, l: newSheet.l + far * (newText.l - newSheet.l) };
}

/** Orange is redder on paper than where it glows, and yellow can be read there only as bronze. */
function accent(color: Lch, { toDark }: Way, _: string, isSecond: boolean): Lch {
    if (color.c < 0.04) return { ...color, l: clamp(1.13 - color.l, 0.2, 0.95) };
    if (toDark) return relit(color, glowing(color.h), color.h + 10 * nearness(color.h, 52, 25));
    const h = color.h - 24 * nearness(color.h, 90, 55);
    return relit(color, isSecond ? printed(h) + 0.07 : 0.42 + 0.75 * color.c, h);
}

function sign(color: Lch, { toDark, isFamily }: Way): Lch {
    const [from, to] = toDark ? [printed(color.h), glowing(color.h)] : [glowing(color.h), printed(color.h)];
    return relit(color, to + (color.l - from) * (isFamily ? -0.8 : 0.4));
}

function folder(color: Lch, way: Way): Lch {
    if (way.isFamily) return sign(color, way);
    return { ...color, l: way.toDark ? clamp(color.l + 0.04, 0.58, 0.85) : clamp(color.l - 0.04, 0.42, 0.76) };
}

function glow({ l, c, h }: Lch, { toDark }: Way): Lch {
    if (toDark) return { l: clamp(1.14 - 0.6 * l, 0.42, 0.75), c: clamp(1.6 * c, 0.05, 0.2), h };
    return { l: clamp(1.95 - 1.67 * l, 0.8, 0.95), c: 0.75 * c, h };
}

function selection({ l, c, h }: Lch, { toDark }: Way): Lch {
    if (c > 0.13) return { l: toDark && l < 0.8 ? Math.max(0.5, l - 0.15) : Math.max(0.7, l), c, h };
    return { l: toDark ? clamp(1.38 - l, 0.42, 0.62) : clamp(1.38 - l, 0.8, 0.9), c, h };
}

/** What is made of the grounds and of what is drawn on them. The first ones are there when the others are made. */
const GROUNDS: Readonly<Record<string, Maker>> = {
    sheet: (_, { newSheet }) => newSheet,
    window: groundOf,
    panel,
    title: groundOf,
    sidebar: groundOf,
    preview: groundOf,
    head: block,
    toolbar: block,
    card,
};
const INKS: Readonly<Record<string, Maker>> = {
    text: (_, { newText }) => newText,
    accent,
    folder,
    quiet: between,
    line: between,
    ...Object.fromEntries(SIGNS.map((name) => [name, sign])),
    patternColor: between,
    weatherColor: between,
};
const LIGHTS: Readonly<Record<string, Maker>> = { glow, selection };

/** The `colors` of a side as they are on the other one. `seen` are all colors of the side that they are from. */
function crossed(colors: Palette, seen: Seen, toDark: boolean): Palette {
    const way = wayOf(colors, seen, toDark);
    const hasGrounds = ["window", "sheet", "text"].some((key) => colors[key]);
    const all: Palette = hasGrounds ? { window: seen.window, sheet: seen.sheet, text: seen.text, ...colors } : colors;
    const made: Palette = {};
    for (const makers of [GROUNDS, INKS, LIGHTS]) {
        const there = Object.keys(makers).filter((key) => all[key]);
        for (const [at, key] of there.entries()) {
            // What was the same color as another stays that. Only menus have to stand out from the sheet.
            const same = key !== "panel" && there.slice(0, at).find((other) => areAlike(all[key], all[other]));
            made[key] = same ? made[same] : madeBy(makers[key], all[key], way);
        }
    }
    return made;
}

function madeBy(maker: Maker, fill: string, way: Way): string {
    const { from, to, at } = fillOf(fill);
    const change = (color: string, isSecond: boolean) => colorOf(maker(lchOf(color), way, middle(fill), isSecond));
    return textOf({ from: change(from, false), to: to && change(to, true), at });
}

function areAlike(one: string, other: string): boolean {
    const [from, to] = [colorsOf(one), colorsOf(other)];
    return from.length === to.length && from.every((color, at) => distance(color, to[at]) < 0.012);
}

/** `theme` with these colors on one side of it, and none of those that it had there. */
export function repainted(theme: Theme, isDarkSide: boolean, colors: Palette): Theme {
    const old = Object.keys(paletteOf(theme, isDarkSide)).map((key) => [key, undefined]);
    return withColors(theme, isDarkSide, { ...Object.fromEntries(old), ...colors });
}

/** A color in a drawing. After "(" or "href=" the same signs are the name of a part of it. */
const PAINT = /(?<!\(|href=.)#(?:[\da-f]{6}|[\da-f]{3})\b/gi;
const MASK = /<mask\b[^]*?<\/mask>/gi;
const GRADIENT = /<(linear|radial)Gradient\b[^>]*[^/]>[^]*?<\/\1Gradient>/gi;

/**
 * `drawings` with each color in them changed. Those with a name, such as "@accent", follow the theme by themselves, and
 * in a mask a color says how much is seen.
 */
export function redrawn(
    drawings: Readonly<Record<string, string>>,
    change: (color: string) => string,
): Record<string, string> {
    const known = new Map<string, string>();
    const paint = (color: string) => {
        const full = color.length > 4 ? color : `#${[...color.slice(1)].map((digit) => digit + digit).join("")}`;
        const made = known.get(full) ?? change(full);
        known.set(full, made);
        return made;
    };
    const all = Object.entries(drawings).map(([name, drawing]) => {
        const masks = masksOf(drawing);
        const bare = masks.reduce((text, mask, at) => text.replace(mask, `<${at}>`), drawing);
        return [name, bare.replace(PAINT, paint).replace(/<(\d+)>/g, (_, at) => masks[at])];
    });
    return Object.fromEntries(all);
}

/** The masks in a drawing, and the gradients that these are filled with. */
function masksOf(drawing: string): string[] {
    const masks: string[] = drawing.match(MASK) ?? [];
    if (masks.length === 0) return masks;
    const gradients = (drawing.match(GRADIENT) ?? []).filter((gradient) => {
        const [, id] = /\bid=['"]([^'"]+)/.exec(gradient) ?? [];
        return masks.some((mask) => mask.includes(`url(#${id})`));
    });
    return [...masks, ...gradients];
}

/**
 * A picture that was drawn for the night, by day, or the other way round. What is lighter than the rest of it still is,
 * and what is gray has something of the `window`.
 */
function relitScene(scene: string, window: string): string {
    const lights: number[] = [];
    redrawn({ scene }, (color) => {
        lights.push(lchOf(color).l);
        return color;
    });
    lights.sort((one, other) => one - other);
    const [least, most] = [lights[0], lights[lights.length - 1]];
    const around = lchOf(window);
    // Words have to be read over all of it.
    const [low, high] = isDark(window) ? [0.13, 0.36] : [clamp(around.l - 0.1, 0.8, 0.87), 0.985];
    const made = redrawn({ scene }, (color) => {
        const { l, c, h } = lchOf(color);
        const rank = lights.indexOf(l) / Math.max(1, lights.length - 1);
        const far = (rank + (l - least) / Math.max(0.01, most - least)) / 2;
        const tint: Tint = c < 0.03 ? { c: Math.max(c, around.c), h: around.h } : { c: Math.min(c, 0.1), h };
        return colorOf({ l: low + far * (high - low), ...tint });
    });
    return made.scene;
}

/**
 * `theme` with its own scene in the light of the window that it has on one side. The scene was drawn for the side that
 * is `good`, where it was behind this `window`.
 */
export function withScene(theme: Theme, isDarkSide: boolean, good: boolean, window: string): Theme {
    const { scene = "none", drawings = {} } = styleOf(theme);
    if ((sideOf(theme, isDarkSide).scene ?? scene) !== "own") return theme;
    const nameOn = (side: boolean) => (side ? "scene-dark" : "scene-light");
    // Of two scenes there is one for each side, whatever their names are.
    const hasBoth = Object.keys(drawings).filter((name) => /^scene(-dark|-light)?$/.test(name)).length > 1;
    const from = hasBoth ? isDarkSide : good;
    const drawing = drawings[nameOn(from)] ?? drawings.scene;
    if (!drawing) return theme;
    const now = middle(wholeOf(paletteOf(theme, isDarkSide), isDarkSide).window);
    const wasDark = from === good ? isDark(middle(window)) : from;
    const made = isDark(now) === wasDark ? drawing : relitScene(drawing, now);
    if (made === (drawings[nameOn(isDarkSide)] ?? drawings.scene)) return theme;
    return withStyle(theme, { drawings: { ...drawings, [nameOn(isDarkSide)]: made } });
}

/** `theme` for the light and the dark, where one side is made from the good one, whose colors are `seen`. */
export function otherSide({ mode: _mode, ...theme }: Theme, isDarkSide: boolean, seen: Seen): Theme {
    const colors = crossed(paletteOf(theme, isDarkSide), seen, !isDarkSide);
    const painted = legible(repainted(theme, !isDarkSide, colors), !isDarkSide);
    const [good, other] = [sideOf(theme, isDarkSide), sideOf(theme, !isDarkSide)];
    const lent = ["scene", "pattern", "weather"].filter((key) => good[key] && !other[key] && !styleOf(theme)[key]);
    const made = withColors(painted, !isDarkSide, Object.fromEntries(lent.map((key) => [key, good[key]])));
    return withScene(made, !isDarkSide, isDarkSide, seen.window);
}

/**
 * `theme` with a light side in the colors of its dark one, and a dark side in those of its light one. If it is seen on
 * one side alone, it is seen on the other one now.
 */
export function swapped(theme: Theme): Theme {
    const seenOn = (isDarkSide: boolean) => wholeOf(paletteOf(theme, isDarkSide), isDarkSide);
    const [good, ...others] = sidesOf(theme);
    if (others.length === 0) return { ...otherSide(theme, good, seenOn(good)), mode: good ? "light" : "dark" };
    return [false, true].reduce((made, isDarkSide) => {
        const colors = crossed(paletteOf(theme, !isDarkSide), seenOn(!isDarkSide), isDarkSide);
        return legible(repainted(made, isDarkSide, colors), isDarkSide);
    }, theme);
}
