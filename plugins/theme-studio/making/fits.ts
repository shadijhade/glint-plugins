// What goes with a look when it becomes a theme of its own: the tags that others find it by, and the side it is made for.

import { ready } from "./check.ts";
import { type Lch, lchOf, middle } from "./color.ts";
import { OPTIONS } from "./options.ts";
import { type Seen, sideOf, styleOf, type Theme } from "./theme.ts";

/** The most tags that a theme can have. */
export const MOST_TAGS = 5;

/** What there is to know of a look for its tags. */
interface Look {
    isDark: boolean;
    window: Lch;
    sheet: Lch;
    accent: Lch;
    /** Its fonts, by their names. */
    fonts: string;
    hasStickers: boolean;
    /** Whether its option `key` is one of `values`, which have a space between them. */
    is(key: string, values: string): boolean;
}

/** What speaks for a tag, and how much. */
type Signs = readonly (readonly [isThere: boolean, points: number])[];

/** From how strong on a color is one, and not a gray that leans to it. */
const COLORED = 0.02;

const isWarm = ({ c, h }: Lch): boolean => c >= COLORED && (h < 115 || h > 340);
const isCold = ({ c, h }: Lch): boolean => c >= COLORED && h > 170 && h < 295;
const isPink = ({ l, c, h }: Lch): boolean => l > 0.6 && c > 0.08 && (h > 320 || h < 25);

const OLD_FONTS = /georgia|cambria|palatino|sitka|constantia|antiqua|garamond|times/i;

/** The tags that themes are looked for with, in the words that all themes have, and what speaks for each. */
const SIGNS_OF: Readonly<Record<string, (look: Look) => Signs>> = {
    light: ({ isDark }) => [[!isDark, 2]],
    dark: ({ isDark }) => [[isDark, 2]],
    calm: ({ window, accent, is }) => [
        [window.c < 0.05 && accent.c < 0.13, 0.7],
        [is("motion", "slow"), 0.3],
    ],
    colorful: ({ window, accent, is }) => [
        [window.c > 0.06, 0.6],
        [accent.c > 0.17, 0.3],
        [is("names", "kinds"), 0.2],
    ],
    cute: ({ accent, hasStickers, is }) => [
        [is("corners", "round full"), 0.3],
        [isPink(accent), 0.3],
        [is("tones", "pastel"), 0.3],
        [hasStickers, 0.3],
    ],
    minimal: ({ window, is }) => [
        [["scene", "pattern", "weather"].every((key) => is(key, "none")), 0.4],
        [window.c < COLORED, 0.1],
        [is("lines", "none"), 0.2],
        [is("icons", "line"), 0.3],
    ],
    retro: ({ is }) => [
        [is("icons", "pixel block"), 0.7],
        [is("film", "scan"), 0.5],
        [is("scene", "sunset rays shapes"), 0.3],
        [is("weather", "code"), 0.3],
    ],
    nature: ({ is }) => [
        [is("scene", "peaks dunes forest meadow sea reef clouds blossom"), 1],
        [is("weather", "snow rain petals leaves fireflies"), 0.6],
    ],
    night: ({ isDark, window, is }) => [
        [isDark, 0.2],
        [isDark && is("scene", "city rooftops planets peaks sunset"), 0.6],
        [isDark && is("weather", "stars fireflies"), 0.5],
        [isDark && isCold(window), 0.4],
    ],
    neon: ({ isDark, accent, is }) => [
        [is("icons", "neon"), 1],
        [isDark && accent.c > 0.19, 0.6],
    ],
    paper: ({ sheet, fonts, is }) => [
        [is("icons", "sketch"), 0.4],
        [sheet.l > 0.9 && sheet.c >= 0.008 && sheet.h > 50 && sheet.h < 115, 0.5],
        [is("film", "grain"), 0.3],
        [is("pattern", "lines grid"), 0.2],
        [OLD_FONTS.test(fonts), 0.4],
    ],
    space: ({ is }) => [
        [is("scene", "planets"), 1.2],
        [is("weather", "stars"), 0.6],
    ],
    warm: ({ window, accent }) => [
        [isWarm(window), 0.5],
        [isWarm(accent), 0.4],
    ],
    cold: ({ window, accent }) => [
        [isCold(window), 0.5],
        [isCold(accent), 0.4],
    ],
};

/** All of these tags. */
export const TAGS: readonly string[] = Object.keys(SIGNS_OF);

/** From how many points on a tag goes with a look. */
const FITS = 0.6;

/** A tag, how much speaks for it, and whether it goes with a look. */
export interface Tag {
    readonly tag: string;
    readonly points: number;
    readonly fits: boolean;
}

/** All usual tags for a side of `theme`, of which all colors are `seen`: those that go with it best are the first. */
export function tagsFor(theme: Theme, isDark: boolean, seen: Seen): Tag[] {
    const style: Record<string, any> = { ...styleOf(theme), ...sideOf(theme, isDark) };
    const [window, sheet, accent] = ["window", "sheet", "accent"].map((key) => lchOf(middle(seen[key])));
    const look: Look = {
        isDark,
        window,
        sheet,
        accent,
        fonts: `${theme.font} ${theme.headFont}`,
        hasStickers: style.stickers?.length > 0,
        is: (key, values) => values.split(" ").includes(style[key] ?? OPTIONS[key].usual),
    };
    return Object.entries(SIGNS_OF)
        .map(([tag, signsOf]) => ({
            tag,
            points: signsOf(look).reduce((sum, [isThere, points]) => sum + (isThere ? points : 0), 0),
        }))
        .sort((one, other) => other.points - one.points)
        .map(({ tag, points }) => ({ tag, points, fits: points >= FITS }));
}

/** What a side has to be for the theme to be made for it: it has its own colors, and what is on it can be seen. */
const GOOD = [["sides", "reads", "folders"], ["sides"]];

/** The side that `theme` is made for, or `undefined` when it is as good on both. */
export function madeFor(theme: Theme, seen: { light: Seen; dark: Seen }): "light" | "dark" | undefined {
    const missingOn = (mode?: "light" | "dark") =>
        ready({ ...theme, mode }, seen).flatMap(({ id, isDone }) => (isDone ? [] : [id]));
    const [both, light, dark] = [missingOn(), missingOn("light"), missingOn("dark")];
    for (const asked of GOOD) {
        const isGood = (missing: readonly string[]) => !missing.some((id) => asked.includes(id));
        if (isGood(both)) return undefined;
        if (isGood(light) !== isGood(dark)) return isGood(light) ? "light" : "dark";
    }
    return undefined;
}
