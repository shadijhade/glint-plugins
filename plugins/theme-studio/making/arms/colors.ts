// The colors of a window from those of a coat of arms. Its colour is the ground, very light by day and very dark by
// night, and the metal is what shines on it.

import { changed, colorOf, lchOf, mixed, readable, textOf } from "../color.ts";
import { type Palette, SIGNS } from "../theme.ts";
import type { Arms } from "./blazon.ts";
import { isMetal } from "./tinctures.ts";

/** Where each sign's color is on the wheel. */
const HUES = { red: 25, orange: 52, yellow: 88, green: 150, teal: 190, blue: 258, purple: 300, pink: 350 };

/** How well words have to be read, and signs. */
const [WORDS, SHAPES] = [4.6, 3.1];

/** What a house has its things in, which heralds call its livery. */
export interface Livery {
    readonly colour: string;
    readonly metal: string;
    /** The colour of its folders where they aren't of gold: the second one of the house, or else the first. */
    readonly folder: string;
    readonly isGold: boolean;
    readonly isBlack: boolean;
    /** Whether the field of its shield is of gold. */
    readonly isOnGold: boolean;
}

/** The livery of a house. */
export function liveryOf({ colours: [main, other = main], metal, shades, field }: Arms): Livery {
    const isGold = metal === "or";
    return {
        colour: shades[main],
        metal: shades[metal],
        // Black folders would only be gray.
        folder: shades[other === "sable" ? main : other],
        isGold,
        isBlack: main === "sable",
        isOnGold: isGold && isMetal(field.tincture),
    };
}

/** `color` no lighter than `most`, and with so `much` of its strength. */
export const deep = (color: string, most: number, much = 1): string =>
    changed(color, ({ l, c }) => ({ l: Math.min(l, most), c: c * much }));

/** A ground that gets a little darker from its top to its foot. */
const falling = (color: string, by: number): string =>
    textOf({ from: color, to: changed(color, ({ l, c }) => ({ l: l * by, c: c * 0.95 })), at: 180 });

/** The signs beside words, each a little in the color of the house. */
function signsOf(house: string, grounds: readonly string[], isDark: boolean): Palette {
    const signs = SIGNS.map((name) => {
        const l = (isDark ? 0.78 : 0.56) + (name === "yellow" ? 0.05 : 0);
        return [name, readable(mixed(colorOf({ l, c: 0.135, h: HUES[name] }), house, 0.1), grounds, SHAPES)];
    });
    return Object.fromEntries(signs);
}

/** The colors by day. The window is pale, or `isDeep`: in the full color of the house, round files on light paper. */
export function dayOf({ colour, metal, folder, isGold, isBlack, isOnGold }: Livery, isDeep: boolean): Palette {
    const { h, c } = lchOf(colour);
    const paper = isOnGold ? { h: lchOf(metal).h, c: 0.045 } : { h, c: isBlack ? 0.006 : 0.024 };
    const pale = colorOf({ ...paper, l: 0.935 });
    const sheet = colorOf({ ...paper, l: 0.985, c: paper.c * 0.35 });
    const panel = colorOf({ ...paper, l: 0.992, c: paper.c * 0.2 });
    const grounds = isDeep ? [sheet, panel] : [sheet, panel, pale];
    const text = colorOf({ l: 0.25, c: Math.min(c, 0.05), h });
    const silver = changed(folder, ({ l, c }) => ({ l: isBlack ? 0.55 : Math.max(l, 0.58), c: c * 0.9 }));
    return {
        window: isDeep ? falling(deep(colour, 0.36, 0.9), 0.84) : textOf({ from: pale, to: sheet, at: 180 }),
        sheet,
        panel,
        text,
        quiet: readable(mixed(text, sheet, 0.36), grounds, WORDS),
        accent: readable(colour, grounds, WORDS),
        folder: isGold ? changed(metal, ({ c }) => ({ l: 0.775, c, h: 78 })) : silver,
        glow: isGold ? metal : colour,
        ...signsOf(colour, grounds, false),
    };
}

/** The colors by night. */
export function nightOf({ colour, metal, folder, isGold, isBlack }: Livery, isDeep: boolean): Palette {
    const { h, c } = lchOf(colour);
    const strong = isBlack ? 0.012 : Math.min(c, 0.15) * 0.36;
    const night = isDeep ? deep(colour, 0.3, 0.75) : colorOf({ l: 0.215, c: strong * 1.15, h });
    const sheet = colorOf({ l: isDeep ? 0.185 : 0.2, c: strong * 0.8, h });
    const panel = colorOf({ l: 0.255, c: strong * 0.95, h });
    const grounds = [sheet, panel, night];
    const text = colorOf({ l: 0.95, c: 0.014, h: isGold ? 90 : h });
    const bright = isGold || isBlack ? metal : changed(colour, ({ c }) => ({ l: 0.64, c: Math.max(c, 0.16) }));
    const silver = changed(folder, ({ c }) => ({ l: 0.6, c: Math.min(c, 0.15) }));
    return {
        window: falling(night, 0.81),
        sheet,
        panel,
        text,
        quiet: readable(mixed(text, sheet, 0.36), grounds, WORDS),
        accent: readable(bright, grounds, WORDS),
        folder: isGold ? changed(metal, ({ c }) => ({ l: 0.76, c, h: 80 })) : silver,
        glow: isBlack ? metal : changed(colour, ({ l, c }) => ({ l: Math.max(l, 0.5), c })),
        ...signsOf(bright, grounds, true),
    };
}
