// The tinctures of heraldry and the rule for them: a metal lies on a colour and a colour on a metal, so that one sees
// from afar what is on a shield.

import type { Dice } from "../chance.ts";
import { colorOf } from "../color.ts";

/** Gold and silver. */
export const METALS = ["or", "argent"] as const;
/** Blue, red, black, green and purple. */
export const COLOURS = ["azure", "gules", "sable", "vert", "purpure"] as const;

export type Metal = (typeof METALS)[number];
export type Colour = (typeof COLOURS)[number];
export type Tincture = Metal | Colour;

/** Whether a tincture is one of the two metals. */
export const isMetal = (tincture: Tincture): tincture is Metal => tincture === "or" || tincture === "argent";

/** Heralds only say "azure", and each house has its own: how light, how strong and where on the wheel it can be. */
const RANGES: Record<Tincture, readonly (readonly [from: number, to: number])[]> = {
    or: [
        [0.8, 0.85],
        [0.135, 0.165],
        [80, 92],
    ],
    argent: [
        [0.955, 0.975],
        [0.006, 0.022],
        [70, 100],
    ],
    azure: [
        [0.38, 0.52],
        [0.12, 0.16],
        [250, 264],
    ],
    gules: [
        [0.48, 0.56],
        [0.18, 0.2],
        [20, 29],
    ],
    sable: [
        [0.22, 0.27],
        [0.012, 0.03],
        [250, 300],
    ],
    vert: [
        [0.4, 0.5],
        [0.09, 0.12],
        [148, 166],
    ],
    purpure: [
        [0.38, 0.46],
        [0.13, 0.16],
        [304, 324],
    ],
};

/** The colors that a house has for the tinctures. */
export type Shades = Readonly<Record<Tincture, string>>;

/** The colors of one house. */
export function shadesOf(throws: Dice): Shades {
    const shades = Object.entries(RANGES).map(([tincture, ranges]) => {
        const [l, c, h] = ranges.map(([from, to]) => throws.between(from, to));
        return [tincture, colorOf({ l, c, h })];
    });
    return Object.fromEntries(shades);
}
