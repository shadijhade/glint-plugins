// What an effect brings beside its colors: a font, corners, a pattern, snow. It comes from half of the way on, one
// thing after another, and whatever the theme draws itself stays.

import type { Theme } from "glint";
import { OPTIONS } from "../options.ts";
import { partOfDrawing, sideOf, styleOf, withColors, withStyle } from "../theme.ts";
import type { Recipe } from "./filter.ts";

/** From here on there is more than colors. */
export const HALF = 0.5;

/** So much of the way it takes until all of it is there. */
const COMING = 0.4;

/** What there is behind the window, by the option that says how strong it is. */
const BEHIND: Readonly<Record<string, string>> = {
    glowStrength: "glowFrom",
    sceneStrength: "scene",
    patternStrength: "pattern",
    weatherStrength: "weather",
};

/** The options that say how strong something is. */
const LEVELS = Object.keys(OPTIONS).filter((key) => OPTIONS[key].isLevel);

/** The corners that a theme can choose apart from all others. */
const CORNERS = Object.keys(OPTIONS).filter((key) => /^corner[A-Z]/.test(key));

/** How the head is laid out. A theme that draws something for its head has chosen this to go with it. */
const HEAD = ["head", "headAlign", "headCover", "headPicture"];

/** `theme` with what `recipe` brings, so far on the way from 0 to 1. */
export function brought(theme: Theme, recipe: Recipe, far: number): Theme {
    const { brings = {} } = recipe;
    const things = Object.keys(brings).filter((key) => !LEVELS.includes(key));
    const coming = things.filter((key, nth) => {
        return far >= HALF + (COMING * nth) / things.length && !isKept(theme, key, brings[key]);
    });
    const [style, beside]: Record<string, unknown>[] = [{}, {}];
    for (const key of coming) (key in OPTIONS ? style : beside)[key] = brings[key];
    if (coming.includes("corners")) for (const key of CORNERS) style[key] ??= undefined;
    for (const key of LEVELS) {
        const level = levelOf(theme, key, recipe, far, coming);
        if (level !== undefined) style[key] = Math.round(level);
    }
    // What came for both sides isn't covered by what one of them had.
    const own = coming.filter((key) => OPTIONS[key]?.hasSides).map((key) => [key, undefined]);
    return [false, true].reduce(
        (next, isDark) => withColors(next, isDark, Object.fromEntries(own)),
        withStyle({ ...theme, ...beside }, style),
    );
}

/** The level of `key` so far on the way. What is new goes with the effect, and all else goes on from what it was. */
function levelOf(theme: Theme, key: string, recipe: Recipe, far: number, coming: string[]): number | undefined {
    const { brings = {}, keeps = 1 } = recipe;
    const [thing, goal] = [BEHIND[key], brings[key]];
    const was = Number(styleOf(theme)[key] ?? OPTIONS[key].usual);
    const along = (end: number) => was + (end - was) * far;
    const has = thing === undefined ? [] : allOf(theme, thing);
    if (OPTIONS[thing]?.hasSides && has.length > 0 && !coming.includes(thing)) return along(was * keeps);
    if (goal === undefined) {
        // An effect colors the window, and more than usual of the desktop over that would leave nothing of it to see.
        const usual = Number(OPTIONS.desktop.usual);
        return key === "desktop" && was > usual ? along(usual) : undefined;
    }
    if (thing in brings && !has.includes(brings[thing])) return coming.includes(thing) ? Number(goal) * far : undefined;
    return along(Number(goal));
}

/** All that `theme` has for `key`, on both sides and for either of them. */
function allOf(theme: Theme, key: string): unknown[] {
    const all = [styleOf(theme), sideOf(theme, false), sideOf(theme, true)].map((part) => part[key]);
    return all.filter((value) => value !== undefined && value !== "none");
}

/**
 * Whether `theme` keeps what it has for `key` and doesn't take this `value`: its scene while that is seen, a pattern that
 * it draws, a head that is made for a drawing, and icons that are more than flat.
 */
function isKept(theme: Theme, key: string, value: unknown): boolean {
    const { drawings = {}, headCover, sceneStrength } = styleOf(theme);
    if (key === "scene") return allOf(theme, key).length > 0 && sceneStrength !== 0;
    if (key === "pattern") return allOf(theme, key).includes("own");
    if (key === "icons") return value === "flat" && allOf(theme, key).some((icons) => icons !== OPTIONS.icons.usual);
    const hasDrawing = headCover === "scene" || Object.keys(drawings).some((name) => partOfDrawing(name) === "bars");
    return HEAD.includes(key) && hasDrawing;
}
