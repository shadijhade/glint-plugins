// Two themes become one: each part from either of them, and the colors as far on the way from the first to the second
// as the person wants.

import { colorOf, fillOf, lchOf, textOf, wayRound } from "./color.ts";
import type { How } from "./garden.ts";
import { legible, otherSide, repainted, sidesOf, wholeOf, withScene } from "./modes.ts";
import {
    type Palette,
    paletteOf,
    type Part,
    partOfDrawing,
    PARTS,
    type Seen,
    styleOf,
    taken,
    type Theme,
    withStyle,
} from "./theme.ts";

/** What of two themes there is in one. */
export interface Mix {
    /** How far all colors are on their way: 0 is the first theme, and 100 the second. */
    colors: number;
    /**
     * Which theme a part is from: the first one, if it isn't named. Of the colors, only the number above decides, but the
     * second theme's background brings those of its own light, pattern and weather with it.
     */
    parts: Partial<Record<Part, "one" | "other">>;
}

/** What is stuck on the window. */
interface Sticker {
    draw: string;
}

/** The colors that are named together, as each is seen beside the others. */
const TOGETHER = ["window", "sheet", "text"];

/** One theme of two. */
export function blended(one: Theme, other: Theme, mix: Mix, seen: How["seen"]): Theme {
    const far = Math.min(1, Math.max(0, mix.colors / 100));
    const parts = PARTS.filter((part) => (part === "colors" ? far >= 0.5 : mix.parts[part] === "other"));
    // Where the colors stay as they are, those behind the window are still the background's.
    const start = far === 0 && parts.includes("background") ? taken(one, other, ["background"]) : one;
    const [light, dark] = [false, true].map((isDarkSide) => paletteBetween(start, other, isDarkSide, far, seen));
    const painted = repainted(repainted(unsmeared(joined(one, other, parts), parts), false, light), true, dark);
    const made = far === 0 || far === 1 ? painted : [false, true].reduce(legible, painted);
    const from = parts.includes("background") ? other : one;
    return sidesOf(made).reduce((theme, isDarkSide) => {
        const good = sidesOf(from).includes(isDarkSide) ? isDarkSide : !isDarkSide;
        return withScene(theme, isDarkSide, good, seen(from, good).window);
    }, made);
}

/** Whether the font of a head is black by itself and gets heavier still, which only smears it. */
export const isSmeared = ({ font = "", headFont = font, headWeight }: Record<string, any>): boolean =>
    /impact|black|heavy/i.test(headFont) && !/thin|regular/.test(headWeight);

/** `theme` with a head that isn't smeared, where one theme gave it the font and another one the weight. */
function unsmeared(theme: Theme, parts: readonly Part[]): Theme {
    const isMixed = parts.includes("text") !== parts.includes("bars");
    return isMixed && isSmeared({ ...theme, ...styleOf(theme) }) ? withStyle(theme, { headWeight: "thin" }) : theme;
}

/** `parts` of `theme` and the rest of `base`, each with the drawings that its signs show. */
export function joined(base: Theme, theme: Theme, parts: readonly Part[]): Theme {
    const made = taken(base, theme, parts);
    const { emblem, folderSign, stickers, drawings } = styleOf(made);
    const all: Record<string, string> = { ...drawings };
    for (const name of ownSignsOf(theme, parts)) all[name] = styleOf(theme).drawings?.[name] ?? all[name];
    const brought = (sign: string | undefined, part: Part) => {
        const name = ownOf(sign);
        const drawing = name && styleOf(parts.includes(part) ? theme : base).drawings?.[name];
        if (!drawing) return sign;
        // What is taken keeps its name, and so the base can have another drawing by it.
        let free = name;
        for (let nth = 2; all[free] && all[free] !== drawing; nth += 1) free = `${name}-${nth}`;
        all[free] = drawing;
        return `own:${free}`;
    };
    const signed = withStyle(made, {
        emblem: brought(emblem, "bars"),
        folderSign: brought(folderSign, "files"),
        stickers: stickers?.map((sticker: Sticker) => ({ ...sticker, draw: brought(sticker.draw, "stickers") })),
    });
    const [shown, before] = [ownSignsOf(signed), [base, theme].flatMap((from) => ownSignsOf(from))];
    const kept = Object.entries(all).filter(([name]) => {
        return partOfDrawing(name) !== "stickers" || shown.includes(name) || !before.includes(name);
    });
    return withStyle(signed, { drawings: kept.length > 0 ? Object.fromEntries(kept) : undefined });
}

/** The name of the theme's own drawing that a sign shows, if it shows one. */
const ownOf = (sign?: string): string | undefined => (sign?.startsWith("own:") ? sign.slice(4) : undefined);

/** The names of its own drawings that a theme shows as signs in these `parts` of it. */
function ownSignsOf(theme: Theme, parts = PARTS): string[] {
    const { emblem, folderSign, stickers = [] } = styleOf(theme);
    const signs: Partial<Record<Part, string[]>> = {
        bars: [emblem],
        files: [folderSign],
        stickers: stickers.map(({ draw }: Sticker) => draw),
    };
    return parts.flatMap((part) => signs[part] ?? []).flatMap((sign) => ownOf(sign) ?? []);
}

/** The colors of one side of both themes, so far on their way from the first to the second. */
function paletteBetween(one: Theme, other: Theme, isDarkSide: boolean, far: number, seen: How["seen"]): Palette {
    if (far === 0 || far === 1) return paletteOf(far === 0 ? one : other, isDarkSide);
    const [from, to] = [one, other].map((theme) => sideFor(theme, isDarkSide, seen));
    const named = new Set([...Object.keys(from.named), ...Object.keys(to.named)]);
    if (TOGETHER.some((key) => named.has(key))) for (const key of TOGETHER) named.add(key);
    return Object.fromEntries([...named].map((key) => [key, fillBetween(from.all[key], to.all[key], far)]));
}

/** The colors on one side of a theme. If it was made for the other side alone, they are made from what is there. */
function sideFor(theme: Theme, isDarkSide: boolean, seen: How["seen"]): { named: Palette; all: Seen } {
    const named = paletteOf(theme, isDarkSide);
    const isMade = Object.keys(named).length === 0 && theme.mode === (isDarkSide ? "light" : "dark");
    if (!isMade) return { named, all: seen(theme, isDarkSide) };
    const made = paletteOf(otherSide(theme, !isDarkSide, seen(theme, !isDarkSide)), isDarkSide);
    return { named: made, all: wholeOf(made, isDarkSide) };
}

function fillBetween(one: string, other: string, far: number): string {
    const [from, to] = [fillOf(one), fillOf(other)];
    const [start, end] = [from.at ?? to.at ?? 0, to.at ?? from.at ?? 0];
    return textOf({
        from: colorBetween(from.from, to.from, far),
        to: colorBetween(from.to ?? from.from, to.to ?? to.from, far),
        at: start + wayRound(start, end) * far,
    });
}

/** What is between two colors, the shorter way round the wheel. The stronger one has more of a say in which it is. */
function colorBetween(one: string, other: string, far: number): string {
    const [from, to] = [lchOf(one), lchOf(other)];
    const c = from.c + (to.c - from.c) * far;
    const turn = c > 0 ? (to.c * far) / c : far;
    return colorOf({ l: from.l + (to.l - from.l) * far, c, h: from.h + wayRound(from.h, to.h) * turn });
}
