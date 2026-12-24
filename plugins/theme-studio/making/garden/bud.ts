// A child of the garden before it is made: the look that it comes from, and what the genes have said about it so far.

import type { Dice } from "../chance.ts";
import type { How } from "../garden.ts";
import { sidesOf, wholeOf } from "../modes.ts";
import { paletteOf, type Part, type Seen, type Theme } from "../theme.ts";
import type { Character } from "./together.ts";

/** A theme and all colors of both its sides. */
export interface Look {
    theme: Theme;
    seen: readonly [light: Seen, dark: Seen];
}

/** Options of a theme, and keys that stand beside its style, by their names. */
export type Options = Record<string, unknown>;

/** How all colors change at once. Each of these is 0 where nothing changes. */
export interface Shift {
    /** By how many degrees all go round the wheel, and by how many more the accent goes. */
    turn: number;
    apart: number;
    /** Cooler below 0, and warmer above. */
    warmth: number;
    /** Darker grounds below 0, and lighter ones above. */
    light: number;
    /** How much stronger the grounds and the accent are: 1 is twice as strong, and -1 half. */
    tint: number;
    strength: number;
    /** How much further from each other all is in light. */
    contrast: number;
}

/** The second color of a window: how far it is from the first one on the wheel and in light, and where it is. */
export interface Blend {
    by: number;
    light: number;
    at: number;
}

/** What there is behind a window beside its scene. */
export interface World {
    /** The weather on the light side and on the dark one. */
    day: string;
    night: string;
    /** How far the light behind the window is from the accent on the wheel. */
    glow: number;
    /** A drawing that comes with Glint and stands in the head. */
    guest?: string;
}

/** What the genes do to a child. */
export interface Change {
    colors: Shift;
    blend?: Blend | "none";
    /** Whether a theme for the light becomes one for the dark, or the other way round. */
    isTurned: boolean;
    /** Whether it becomes so different that nothing fits any more that was drawn for its parent. */
    isOther: boolean;
    options: Options;
    /** Where it moves to. */
    world?: World;
}

/** One child before it is made. */
export interface Bud {
    /** The look of its parent, or what there is of both parents. */
    look: Look;
    parents: readonly Theme[];
    nth: number;
    wild: number;
    free: readonly Part[];
    throws: Dice;
    orders: Orders;
}

/** The orders in which the children go through all that there is, so that each of them gets something else. */
export interface Orders {
    genes: readonly string[];
    characters: readonly Character[];
    sceneries: readonly string[];
    layouts: readonly string[];
    ways: readonly (readonly boolean[])[];
    turn: number;
}

/** `value`, or the end of the way from `least` to `most` that is nearer to it. */
export const clamp = (value: number, least: number, most: number): number => Math.min(most, Math.max(least, value));

/** The colors on the first side that a look is seen on. */
export const shown = ({ theme, seen }: Look): Seen => seen[Number(sidesOf(theme)[0])];

/** A theme with its colors: as Glint has `seen` them, or as they are worked out here for one that is only made now. */
export const lookOf = (theme: Theme, seen?: How["seen"]): Look => {
    const colorsOn = seen ?? ((_, isDarkSide) => wholeOf(paletteOf(theme, isDarkSide), isDarkSide));
    return { theme, seen: [colorsOn(theme, false), colorsOn(theme, true)] };
};
