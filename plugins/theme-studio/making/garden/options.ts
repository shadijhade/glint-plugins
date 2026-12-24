// The options that a child gets, what can't be together among them, and what becomes of what was drawn for its parent.

import { changed, colorOf, colorsOf, contrast, eachOf, isDark, lchOf, middle, wayRound } from "../color.ts";
import { isSmeared, joined } from "../mix.ts";
import { sidesOf, wholeOf } from "../modes.ts";
import { OPTIONS } from "../options.ts";
import {
    type Palette,
    type Part,
    partOf,
    partOfDrawing,
    sideOf,
    styleOf,
    type Theme,
    withColors,
    withStyle,
} from "../theme.ts";
import type { Change, Options, World } from "./bud.ts";

/** The options that stand beside the style of a theme. */
export const BESIDE: Readonly<Record<string, Part>> = { font: "text", headFont: "text", stripes: "files" };

const partOfOption = (key: string): Part => BESIDE[key] ?? partOf(key) ?? "background";

/** What an option is in a theme, also where the theme says nothing about it. */
export function valueOf(theme: Theme, key: string): unknown {
    const from: Options = BESIDE[key] ? { ...theme } : styleOf(theme);
    return from[key] ?? OPTIONS[key]?.usual ?? "";
}

/** How round each part of the window is by itself. */
const CORNERS = ["cornerRows", "cornerTabs", "cornerControls", "cornerPanels", "cornerSheet", "cornerBar"];

/** Whether some of these `drawings` are for a part of a theme. */
export const isDrawn = (part: Part, drawings: Readonly<Record<string, string>> = {}): boolean =>
    Object.keys(drawings).some((name) => partOfDrawing(name) === part);

const hasHeadArt = (drawings?: Readonly<Record<string, string>>): boolean => isDrawn("bars", drawings);

/** Says what is there instead, if some of the `options` of a theme that is seen on these `sides` can't be together. */
type Rule = (options: Record<string, any>, sides: readonly boolean[]) => Options | false | undefined;

const RULES: readonly Rule[] = [
    ({ lines, depth }) => lines === "none" && depth === "none" && { depth: "soft" },
    ({ rows, lines }) => rows === "ruled" && lines === "none" && { rows: "plain" },
    // What is seen under the files has to be nearly as calm as a sheet.
    ({ sheet, light, dark }) => sheet === "open" && !isCalm(light, dark) && { sheet: "joined" },
    ({ seeThrough = 50, light, dark }) => seeThrough > 15 && !isCalm(light, dark) && { seeThrough: 0 },
    // Text is hard to read on a paper that is as strong as a poster.
    ({ rows, light }) => rows !== "cards" && isStrong(light?.sheet) && { rows: "cards" },
    // The color of cards can be the wood of a shelf, which nobody can write on.
    ({ rows, light, dark }) => rows === "cards" && [light, dark].some(hasShelf) && { rows: "plain" },
    ({ tiles, light, dark }) => /card|polaroid/.test(tiles) && [light, dark].some(hasShelf) && { tiles: "shelf" },
    ({ sheet, tabs }) => sheet === "open" && tabs === "folder" && { tabs: "top" },
    // The lines of a screen and dark edges look like dirt on paper.
    ({ film, dark }, sides) =>
        /scan|vignette/.test(film) && (sides.includes(false) || isFramed(dark)) && { film: "none" },
    ({ scene, glowStrength = 50 }) => scene === "clouds" && glowStrength > 45 && { glowStrength: 45 },
    // A pattern that was drawn to be seen between islands is under words where there are none, and under tabs.
    ({ pattern, patternStrength = 50, sheet, tabs = "sidebar" }) => {
        const isUnderWords = sheet !== "islands" || tabs !== "sidebar";
        return pattern === "own" && patternStrength > 45 && isUnderWords && { patternStrength: 45 };
    },
    ({ barShape, barFill }) => barShape === "flat" && barFill && { barFill: "panel" },
    (options) => isSmeared(options) && { headWeight: "thin" },
    ({ head, drawings }) => head === "small" && hasHeadArt(drawings) && { head: "regular" },
    ({ headAlign, drawings }) => headAlign === "center" && hasHeadArt(drawings) && { headAlign: "start" },
    // The words on a head fit its own color, which a picture would hide. In the reef, fish swim over the words.
    ({ headCover, scene, light, dark, drawings }) => {
        const isPlain = !scene || scene === "reef" || light?.head || dark?.head;
        return headCover === "scene" && isPlain && !hasHeadArt(drawings) && { headCover: "none" };
    },
    ({ headCover, light, dark, drawings }) =>
        headCover === "scene" && (light?.head || dark?.head) && hasHeadArt(drawings) && { headCover: "none" },
];

const isStrong = (fill?: string): boolean => Boolean(fill) && colorsOf(fill!).some((color) => lchOf(color).c > 0.06);

/** Whether the cards of a side are too far from its sheet in light to be papers on it. */
const hasShelf = (side?: Palette): boolean =>
    Boolean(side?.card && side.sheet) && contrast(side!.card, side!.sheet) > 1.6;

/** Whether light files are in a dark window, or dark ones in a light window. */
const isFramed = (side?: Palette): boolean =>
    Boolean(side?.window && side.sheet) && isDark(middle(side!.window)) !== isDark(side!.sheet);

/** Whether files can be read on the window itself. */
const isCalm = (light?: Palette, dark?: Palette): boolean => !isStrong(light?.window) && ![light, dark].some(isFramed);

/** `theme` with the options that a child gets, in all parts that are `free`. */
export function dressed(theme: Theme, { options, world, isOther }: Change, free: readonly Part[]): Theme {
    const said = Object.fromEntries(Object.entries(options).filter(([key]) => free.includes(partOfOption(key))));
    const isNew = (key: string) => key in said && said[key] !== valueOf(theme, key);
    let made = withOptions(theme, said);
    if (isNew("corners")) made = withOptions(made, Object.fromEntries(CORNERS.map((key) => [key, ""])));
    if (isNew("icons")) made = withoutDrawings(made, "files");
    if (isOther) made = withoutArt(made, free);
    if (world) made = movedInto(made, world, free);
    return joined(made, theme, []);
}

/** `theme` without what can't be together, in all parts that are `free`. What a parent has too was made on purpose. */
export function settled(theme: Theme, parents: readonly Theme[], free: readonly Part[]): Theme {
    const insteadIn = (one: Theme, rule: Rule) => rule({ ...one, ...styleOf(one) }, sidesOf(one));
    let made = theme;
    for (const rule of RULES) {
        const instead = insteadIn(made, rule);
        if (!instead || parents.some((parent) => insteadIn(parent, rule))) continue;
        if (Object.keys(instead).every((key) => free.includes(partOfOption(key)))) made = withOptions(made, instead);
    }
    return free.includes("background") ? wellLit(made, parents) : made;
}

/** `theme` with a light on its dark side that doesn't make mud of the window, unless a parent has it so. */
function wellLit(theme: Theme, parents: readonly Theme[]): Theme {
    const { window, light } = nightOf(theme);
    const isKnown = (parent: Theme) => nightOf(parent).window === window && nightOf(parent).light === light;
    if (!light || parents.some(isKnown)) return theme;
    const ground = lchOf(middle(window));
    const isWarm = ground.c > 0.02 && Math.abs(wayRound(ground.h, 45)) < 65;
    const lit = eachOf(light, (color) => {
        const { h } = lchOf(color);
        if (isWarm && h > 95 && h < 200) return changed(color, () => ({ h: 75 }));
        return h > 95 && h < 148 ? changed(color, () => ({ h: h < 118 ? 80 : 150 })) : color;
    });
    return lit === light ? theme : withColors(withStyle(theme, { glowFrom: "own" }), true, { glow: lit });
}

/** The window on the dark side of a theme and the light behind it, if that isn't the light of the folder. */
function nightOf(theme: Theme): { window: string; light?: string } {
    const { glowFrom, dark = {} } = styleOf(theme);
    const light = glowFrom === "own" ? (dark.glow ?? dark.accent) : glowFrom === "accent" ? dark.accent : undefined;
    return { window: wholeOf(dark, true).window, light };
}

/** `theme` with these options. It doesn't say what is as Glint comes, and "" is that too. */
function withOptions(theme: Theme, options: Options): Theme {
    const [beside, inside]: [Options, Options] = [{ ...theme }, {}];
    for (const [key, value] of Object.entries(options)) {
        const isUsual = value === "" || value === OPTIONS[key]?.usual;
        if (!BESIDE[key]) inside[key] = isUsual ? undefined : value;
        else if (isUsual) delete beside[key];
        else beside[key] = value;
    }
    return withStyle(beside as unknown as Theme, inside);
}

/** `theme` without its own drawings for a part of it. */
function withoutDrawings(theme: Theme, part: Part): Theme {
    const all = Object.entries(styleOf(theme).drawings ?? {}).filter(([name]) => partOfDrawing(name) !== part);
    return withStyle(theme, { drawings: all.length > 0 ? Object.fromEntries(all) : undefined });
}

/** `theme` without what was drawn for its head, and without what is stuck on it. */
function withoutArt(theme: Theme, free: readonly Part[]): Theme {
    const bare = free.includes("bars") ? withOptions(withoutDrawings(theme, "bars"), { emblem: "" }) : theme;
    return free.includes("stickers") ? withStyle(bare, { stickers: undefined }) : bare;
}

/** How large a guest is in each head that has room for one. */
const GUESTS: Readonly<Record<string, number>> = { large: 76, huge: 100, poster: 124 };

/** `theme` in another world: with its weather, its light and its guest, and without what was drawn for the last one. */
function movedInto(theme: Theme, world: World, free: readonly Part[]): Theme {
    const sides = sidesOf(theme);
    const isEven = sides.length === 1 || world.day === world.night;
    const weather = isEven ? (sides[0] ? world.night : world.day) : "none";
    const light = sideInto(theme, false, world, !isEven);
    const dark = sideInto(theme, true, world, !isEven);
    const made = withOptions(withoutDrawings(withStyle(theme, { light, dark }), "background"), { weather });
    const hasRoom = free.includes("bars") && free.includes("stickers") && !hasHeadArt(styleOf(made).drawings);
    if (!world.guest || !hasRoom) return made;
    const now = String(valueOf(made, "head"));
    const head = now in GUESTS ? now : "large";
    const sticker = { draw: `art:${world.guest}`, at: "bottom-end", x: 20, y: 6, size: GUESTS[head], on: "head" };
    return withStyle(withOptions(made, { head, headAlign: "start", headChips: false }), { stickers: [sticker] });
}

/** What a theme says for one side of it, in another world. */
function sideInto(theme: Theme, isDarkSide: boolean, world: World, hasOwnWeather: boolean): Options | undefined {
    const { scene, pattern, weather, patternColor, weatherColor, glow, ...rest } = sideOf(theme, isDarkSide);
    const made: Options = { ...rest };
    if (hasOwnWeather) made.weather = isDarkSide ? world.night : world.day;
    // The accent itself is a light in the dark, but by day it is only a dark spot.
    if (sidesOf(theme).includes(isDarkSide) && (world.glow !== 0 || !isDarkSide)) {
        const accent = lchOf(middle(wholeOf(rest, isDarkSide).accent));
        const h = accent.h + world.glow;
        made.glow = colorOf(isDarkSide ? { ...accent, h } : { l: 0.86, c: Math.min(accent.c, 0.1), h });
    }
    return Object.keys(made).length > 0 ? made : undefined;
}
