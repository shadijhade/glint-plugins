// A theme as its file has it, taken apart and put together. Its `style` says only what isn't as Glint comes, and what is
// taken out of it is as Glint comes again. Nothing here changes the theme that it is given: each gives a new one.

import type { Theme } from "glint";
import { eachOf } from "./color.ts";
import { type Option, OPTIONS } from "./options.ts";

export type { Theme } from "glint";

/** The colors of the light or the dark side of a theme, by their names. What isn't chosen isn't there. */
export type Palette = Record<string, string>;

/** All colors as they are seen, with those that Glint works out where the theme names none. */
export type Seen = Record<string, string>;

/** What a theme can be taken apart into. */
export type Part = "colors" | "background" | "shapes" | "files" | "bars" | "text" | "stickers";

export const PARTS: readonly Part[] = ["colors", "background", "shapes", "files", "bars", "text", "stickers"];

/** The colors that can be grounds of two colors. */
export const FILLS = [
    "window",
    "title",
    "sidebar",
    "head",
    "toolbar",
    "preview",
    "accent",
    "selection",
    "glow",
] as const;

/** The colors that are only one. */
export const PLAIN = [
    "sheet",
    "panel",
    "card",
    "text",
    "quiet",
    "line",
    "folder",
    "red",
    "orange",
    "yellow",
    "green",
    "teal",
    "blue",
    "purple",
    "pink",
    "patternColor",
    "weatherColor",
] as const;

/** The colors of the signs, in the order of the wheel. */
export const SIGNS = ["red", "orange", "yellow", "green", "teal", "blue", "purple", "pink"] as const;

/** The colors that belong to what is behind the window. */
const BEHIND = ["glow", "patternColor", "weatherColor", "scene", "pattern", "weather"];

/** The keys beside the style, and the part that each is in. */
const BESIDE: Readonly<Record<string, Part>> = {
    mode: "colors",
    backdrop: "background",
    font: "text",
    headFont: "text",
    codeFont: "text",
    textWeight: "text",
    stripes: "files",
};

const isColorKey = (key: string): boolean =>
    (FILLS as readonly string[]).includes(key) || (PLAIN as readonly string[]).includes(key);

/** The style of `theme`, which can be empty. */
export const styleOf = (theme: Theme): Record<string, any> => theme.style ?? {};

/** What `theme` has for the light or the dark. */
export const sideOf = (theme: Theme, isDark: boolean): Record<string, string> =>
    styleOf(theme)[isDark ? "dark" : "light"] ?? {};

/** The colors that `theme` has chosen for the light or the dark. */
export function paletteOf(theme: Theme, isDark: boolean): Palette {
    return Object.fromEntries(Object.entries(sideOf(theme, isDark)).filter(([key]) => isColorKey(key)));
}

/** `theme` with these keys of its style. One that is `undefined` is as Glint comes. */
export function withStyle(theme: Theme, style: Record<string, unknown>): Theme {
    return { ...theme, style: known({ ...styleOf(theme), ...style }) };
}

/** `theme` with these colors on one side of it. One that is `undefined` is Glint's own. */
export function withColors(theme: Theme, isDark: boolean, colors: Record<string, string | undefined>): Theme {
    const side = known({ ...sideOf(theme, isDark), ...colors });
    return withStyle(theme, { [isDark ? "dark" : "light"]: Object.keys(side).length > 0 ? side : undefined });
}

/** `theme` with each color that it has chosen changed. `change` hears what it is for and on which side. */
export function mapColors(theme: Theme, change: (color: string, key: string, isDark: boolean) => string): Theme {
    return [false, true].reduce((theme, isDark) => {
        const colors = Object.entries(paletteOf(theme, isDark)).map(([key, fill]) => {
            return [key, eachOf(fill, (color) => change(color, key, isDark))];
        });
        return withColors(theme, isDark, Object.fromEntries(colors));
    }, theme);
}

/** `all` without what isn't known. */
const known = (all: Record<string, unknown>): Record<string, any> =>
    Object.fromEntries(Object.entries(all).filter(([, value]) => value !== undefined));

/** What a drawing by this `name` is for. */
export function partOfDrawing(name: string): Part {
    const [first] = name.split("-");
    if (["scene", "pattern"].includes(name) || /^(scene|pattern)-(dark|light)$/.test(name)) return "background";
    if (name === "head" || /^head-(dark|light)$/.test(name)) return "bars";
    return ["folder", "file", "place"].includes(first) ? "files" : "stickers";
}

/** Which part of a theme the `key` of its style is in. The two sides are in more than one. */
export function partOf(key: string): Part | undefined {
    const option: Option | undefined = OPTIONS[key];
    return option?.part ?? (key === "stickers" ? "stickers" : undefined);
}

/** `parts` of `theme`, and all the rest as `base` has it. It is called what `base` is. */
export function taken(base: Theme, theme: Theme, parts: readonly Part[]): Theme {
    const of = (part: Part | undefined) => (part && parts.includes(part) ? theme : base);
    const beside = Object.entries(BESIDE).map(([key, part]) => [key, of(part)[key as keyof Theme]]);
    const keys = new Set([...Object.keys(styleOf(base)), ...Object.keys(styleOf(theme))]);
    const style: Record<string, unknown> = {};
    for (const key of keys) {
        if (["light", "dark", "drawings"].includes(key)) continue;
        style[key] = styleOf(of(partOf(key)))[key];
    }
    for (const isDark of [false, true]) {
        const all = { ...sideOf(base, isDark), ...sideOf(theme, isDark) };
        const side = Object.keys(all).map((key) => {
            return [key, sideOf(of(BEHIND.includes(key) ? "background" : "colors"), isDark)[key]];
        });
        const there = known(Object.fromEntries(side));
        style[isDark ? "dark" : "light"] = Object.keys(there).length > 0 ? there : undefined;
    }
    const drawings = [base, theme].flatMap((from) => {
        const all = Object.entries<string>(styleOf(from).drawings ?? {});
        return all.filter(([name]) => of(partOfDrawing(name)) === from);
    });
    style.drawings = drawings.length > 0 ? Object.fromEntries(drawings) : undefined;
    return { ...(known({ ...base, ...Object.fromEntries(beside) }) as Theme), style: known(style) };
}

/** The parts in which two themes look otherwise. */
export function differs(one: Theme, other: Theme): Part[] {
    return PARTS.filter((part) => !isSame(one, taken(one, other, [part])));
}

/** What each part of a theme looks like, as texts. Some have large drawings, and no theme ever changes. */
const partTexts = new WeakMap<Theme, Partial<Record<Part, string>>>();

function textOfPart(theme: Theme, part: Part): string {
    const texts = partTexts.get(theme) ?? {};
    partTexts.set(theme, texts);
    return (texts[part] ??= textOfLook({ ...taken(plain(), theme, [part]), mode: undefined }));
}

/** Whether two themes have this `part` alike, whichever side they ask for. It is quick for those that were asked about before. */
export const isAlikeIn = (part: Part, one: Theme, other: Theme): boolean =>
    textOfPart(one, part) === textOfPart(other, part);

/** Whether two themes look the same, whatever they are called. */
export function isSame(one: Theme, other: Theme): boolean {
    return textOfLook(one) === textOfLook(other);
}

/** What a theme looks like, as one text: the same for all that look the same. */
export function textOfLook({ name: _name, author: _author, about: _about, tags: _tags, ...look }: Theme): string {
    const sorted = (value: unknown): unknown => {
        if (Array.isArray(value)) return value.map(sorted);
        if (Object(value) !== value) return value;
        const entries = Object.entries(value as object).filter(([, value]) => value !== undefined);
        return Object.fromEntries(
            entries.sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, value]) => [key, sorted(value)]),
        );
    };
    return JSON.stringify(sorted({ ...look, style: look.style ?? {} }));
}

/** Glint as it comes. */
export const plain = (name = ""): Theme => ({ glint: "theme", version: 1, name });
