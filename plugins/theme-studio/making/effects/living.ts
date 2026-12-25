// What lives on a window: lights, clouds, fish. An effect of this kind leaves the colors as they are, and sticks
// drawings on the window that move by themselves. They lie behind everything that the theme has stuck on it.

import type { Theme } from "glint";
import { styleOf, withStyle } from "../theme.ts";

/** One thing that is there: what it shows, where it is, and how it moves. */
export interface Living {
    /** The name of its drawing. */
    readonly draw: string;
    readonly on: "window" | "sidebar" | "files" | "head";
    readonly at: string;
    readonly x: number;
    readonly y: number;
    readonly size: number;
    readonly moves: "still" | "floats" | "drifts" | "glows" | "passes";
    readonly strength?: number;
    /** How far it is turned, in degrees round the clock. */
    readonly turn?: number;
    /** Whether it looks the other way than it was drawn, and goes there too. */
    readonly flip?: boolean;
    /** How wide its part of the window has to be for it to be there. */
    readonly room?: number;
    /** Whether nothing of the sidebar is written over it. */
    readonly keepsClear?: boolean;
}

/** What such an effect is called, what it draws, and where that is. */
export interface Alive {
    id: string;
    label: string;
    detail: string;
    /** Its drawings, by names that no other effect has. */
    drawings: Readonly<Record<string, string>>;
    /** The first of them is there with a little of the effect, and the last only with all of it. */
    things: readonly Living[];
}

/** The most that a theme can have of both. */
const [MOST_STICKERS, MOST_DRAWINGS] = [24, 64];

/** How much of its strength something has on each layer. Under the files it is paler: their words are read over it. */
const SEEN: Readonly<Record<Living["on"], number>> = { window: 0.95, sidebar: 0.95, files: 0.65, head: 0.9 };

/** What a sticker says that shows the drawing `name`. */
const own = (name: string): string => `own:${name}`;

/** `theme` with so much of an effect on it, from 0 to 100: the more, the more there is, and the plainer that is. */
export function enlivened(theme: Theme, { drawings, things }: Alive, strength: number): Theme {
    const far = Math.min(1, Math.max(0, strength / 100));
    if (far === 0) return theme;
    const { stickers = [], drawings: drawn = {} } = styleOf(theme);
    // Where it was there before, it is so once more and not twice.
    const names = things.map(({ draw }) => own(draw));
    const others = stickers.filter(({ draw }: { draw?: string }) => !names.includes(draw ?? ""));
    const count = Math.min(MOST_STICKERS - others.length, Math.max(1, Math.round(things.length * far)));
    const all = { ...drawn, ...drawings };
    if (count <= 0 || Object.keys(all).length > MOST_DRAWINGS) return theme;
    const there = things.slice(0, count).map(({ draw, strength = 100, ...rest }) => ({
        ...rest,
        draw: own(draw),
        strength: Math.round(strength * SEEN[rest.on] * (0.5 + far / 2)),
    }));
    return withStyle(theme, { stickers: [...there, ...others], drawings: all });
}
