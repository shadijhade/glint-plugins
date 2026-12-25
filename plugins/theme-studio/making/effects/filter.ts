// What all effects do alike: each color goes evenly from what is seen to what the effect makes of it. What an effect
// makes of which color, and what else it brings, is its recipe.

import type { Theme } from "glint";
import { changed, eachOf, fillOf, isDark, lchOf, middle, mixed, textOf, wayRound } from "../color.ts";
import { type Palette, paletteOf, type Seen, sideOf, SIGNS, styleOf, withColors } from "../theme.ts";
import { brought, HALF } from "./brought.ts";
import { legible } from "./legible.ts";

/** What becomes of a color. It can hear what the color is for. */
export type Dye = (color: string, key: string) => string;

/** What an effect makes of the colors of one side. */
export interface Dyes {
    /** The window, with its title bar and its sidebar where those have colors of their own. */
    window: Dye;
    /** What the window goes to at its foot, for one of two colors. */
    foot?: Dye;
    /** The way it goes there: 180 is down. */
    at?: number;
    /** What the files lie on. */
    sheet: Dye;
    /** Menus, cards and the toolbar. */
    panel: Dye;
    text: Dye;
    quiet: Dye;
    /** What is selected or on. */
    accent: Dye;
    /** The colors that files are told apart by, and that of folders where those have no dye of their own. */
    sign: Dye;
    folder?: Dye;
    /** The lines of a theme that has a color for them. */
    line?: Dye;
    /** Colors that come with the effect, for a light or a pattern that it brings. */
    own?: Readonly<Palette>;
}

/** What an effect is called and what it does. */
export interface Recipe {
    id: string;
    label: string;
    detail: string;
    /** What it makes of the colors where the files lie on something light, or on something dark. */
    dyes(isDark: boolean, seen: Seen): Dyes;
    /** What is between a color and what becomes of it, where that isn't the straight way. */
    way?(color: string, goal: string, far: number): string;
    /** What a theme says beside its colors. The first of it comes half of the way, and the last near the end. */
    brings?: Readonly<Record<string, string | number | boolean>>;
    /** How much of a scene, a pattern or a weather that the theme has is there in the end, from 0 to 1. */
    keeps?: number;
}

/** The colors that every effect writes. All others follow from these, unless the theme names them. */
const ALWAYS = ["window", "sheet", "panel", "text", "quiet", "accent", "folder", ...SIGNS];

/** The grounds, each with the dye that it takes. */
const GROUNDS: Readonly<Record<string, "window" | "sheet" | "panel">> = {
    window: "window",
    title: "window",
    sidebar: "window",
    sheet: "sheet",
    preview: "sheet",
    panel: "panel",
    card: "panel",
    head: "panel",
    toolbar: "panel",
};

/** From this strength on, a head or a toolbar is a colorful one. */
const COLORFUL = 0.09;

/** `theme` with so much of an effect on it, from 0 to 100. `seen` is what it looks like without. */
export function filtered(theme: Theme, recipe: Recipe, strength: number, seen: { light: Seen; dark: Seen }): Theme {
    const far = Math.min(1, Math.max(0, strength / 100));
    if (far === 0) return theme;
    const sides = [false, true].filter((isDarkSide) => isShown(theme, isDarkSide));
    const colored = sides.reduce((next, isDarkSide) => {
        const colors = dyed(theme, isDarkSide, isDarkSide ? seen.dark : seen.light, recipe, far);
        return withColors(next, isDarkSide, colors);
    }, theme);
    return brought(colored, recipe, far);
}

/** Whether a side of `theme` is ever seen, or has been thought of. */
function isShown(theme: Theme, isDarkSide: boolean): boolean {
    const isOnlyOther = theme.mode === (isDarkSide ? "light" : "dark");
    return !isOnlyOther || Object.keys(sideOf(theme, isDarkSide)).length > 0;
}

/** The colors of one side so far on their way: those that every effect writes, those it names, and the effect's own. */
function dyed(theme: Theme, isDarkSide: boolean, seen: Seen, recipe: Recipe, far: number): Palette {
    const isOpen = (recipe.brings?.sheet ?? styleOf(theme).sheet) === "open";
    const isOnDark = isDark(seen.sheet);
    const [dyes, others] = [recipe.dyes(isOnDark, seen), recipe.dyes(!isOnDark, seen)];
    const { own = {} } = dyes;
    const goal = (key: string): string => {
        const fill = seen[key];
        if (own[key]) return own[key];
        // The files of an open sheet lie on the window itself.
        if (key === "sheet" && isOpen) return middle(goal("window"));
        if (isBlock(key, fill)) return blockOf(key, fill, dyes.accent, recipe.brings?.marks === "solid");
        // What is light beside dark files stays so, and becomes what it would beside light ones.
        if (key in GROUNDS) return groundOf(key, fill, isDark(middle(fill)) === isOnDark ? dyes : others);
        return inkOf(key, fill, dyes);
    };
    const named = Object.keys(paletteOf(theme, isDarkSide));
    const keys = [...new Set([...ALWAYS, ...named, ...(far >= HALF ? Object.keys(own) : [])])];
    const each = (color: (key: string) => string): Palette => Object.fromEntries(keys.map((key) => [key, color(key)]));
    const goals = legible(each(goal), seen);
    const now = each((key) => between(seen[key], goals[key], far, recipe.way));
    return legible(now, seen, far, goals);
}

/** Whether `fill` is a strong color with words on it: what is selected, or a colorful head or toolbar. */
const isBlock = (key: string, fill: string): boolean =>
    key === "selection" || (["head", "toolbar"].includes(key) && lchOf(fillOf(fill).from).c > COLORFUL);

/** What becomes of such a color. It stays as light as it is, for the words on it, unless the effect is a bold one. */
const blockOf = (key: string, fill: string, accent: Dye, isBold: boolean): string =>
    eachOf(fill, (part) => {
        const color = accent(part, key);
        return isBold ? color : changed(color, () => ({ l: lchOf(part).l }));
    });

/** What becomes of a ground. */
function groundOf(key: string, fill: string, dyes: Dyes): string {
    const { from, to = from } = fillOf(fill);
    if (["window", "sidebar"].includes(key) && dyes.foot) {
        return textOf({ from: dyes.window(from, key), to: dyes.foot(to, key), at: dyes.at });
    }
    return eachOf(fill, (part) => dyes[GROUNDS[key]](part, key));
}

/** What becomes of a color that is no ground. */
function inkOf(key: string, fill: string, dyes: Dyes): string {
    if (key === "text" || key === "quiet") return dyes[key](fill, key);
    if (key === "patternColor") return dyes.text(fill, key);
    if (key === "line") return dyes.line?.(fill, key) ?? mixed(fill, dyes.text(fill, key), 0.2);
    if (key === "folder") return (dyes.folder ?? dyes.sign)(fill, key);
    if (key === "accent" || key === "glow") return eachOf(fill, (part) => dyes.accent(part, key));
    return dyes.sign(fill, key);
}

/** What is so far on the way from one ground to another, each of its colors on its own way. */
function between(one: string, other: string, far: number, way: Recipe["way"] = mixed): string {
    if (far === 1) return other;
    const [from, to] = [fillOf(one), fillOf(other)];
    if (!from.to && !to.to) return way(from.from, to.from, far);
    const start = from.at ?? to.at ?? 0;
    return textOf({
        from: way(from.from, to.from, far),
        to: way(from.to ?? from.from, to.to ?? to.from, far),
        at: start + wayRound(start, to.at ?? start) * far,
    });
}
