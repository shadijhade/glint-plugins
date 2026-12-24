// The stickers that an agent wants to have on the window, as Glint takes them.

import { isColor } from "../color.ts";
import { INKS } from "./drawing.ts";
import { motif, nearest, type Read } from "./values.ts";

/** Where a sticker can keep to, and how far to the front it can be. */
export const SPOTS = ["top-start", "top", "top-end", "start", "middle", "end", "bottom-start", "bottom", "bottom-end"];
export const LAYERS = ["window", "files", "head", "breakout", "sidebar", "top"];

/** How a sticker can move. */
export const MOVES = ["still", "floats", "drifts", "glows", "passes"];

/** The most stickers that a theme has. */
export const MOST_STICKERS = 24;

/** The numbers of a sticker, from which to which they go, and what they are where nothing is said. */
export const NUMBERS: Readonly<Record<string, readonly [least: number, most: number, usual: number]>> = {
    x: [-4000, 4000, 24],
    y: [-4000, 4000, 24],
    size: [12, 1000, 120],
    turn: [-360, 360, 0],
    strength: [0, 100, 100],
    room: [0, 4000, 0],
};

/** What a sticker says with one of a few names. */
const NAMED: Readonly<Record<string, readonly string[]>> = { at: SPOTS, on: LAYERS, moves: MOVES };

/** All that a sticker can say, in words. */
const ALL = "draw, at, on, x, y, size, turn, flip, color, strength, moves, mirrors, room and keepsClear";

/** The colors that a sticker can have by their names. */
const ROLES = INKS.filter((ink) => !["color", "light", "dark"].includes(ink));

function valueOf(key: string, value: unknown, drawings: readonly string[]): Read {
    if (key === "draw") return motif(value, drawings);
    if (key in NUMBERS) {
        const [least, most] = NUMBERS[key];
        const number = Number(value);
        if (value === "" || Number.isNaN(number)) return { why: `it is a number from ${least} to ${most}` };
        return { value: Math.round(Math.min(most, Math.max(least, number))) };
    }
    if (["flip", "mirrors", "keepsClear"].includes(key)) {
        return typeof value === "boolean" ? { value } : { why: "it is true or false" };
    }
    const color = String(value).replace(/^@/, "");
    if (key === "color") {
        if (isColor(color) || ROLES.includes(color)) return { value: color };
        return { why: `it is "#rrggbb" or one of ${ROLES.join(", ")}` };
    }
    const all = NAMED[key];
    if (!all) return { why: `a sticker has no "${key}", but ${ALL}` };
    if (all.includes(String(value))) return { value };
    const near = nearest(String(value), all);
    return { why: `it is one of ${all.join(", ")}${near ? `. The nearest is "${near}"` : ""}` };
}

/** One sticker as Glint takes it, and what of it couldn't be taken. Without anything to draw there is none. */
export function stickerIn(
    given: Record<string, unknown>,
    drawings: readonly string[],
): { sticker?: Record<string, unknown>; refused: string[] } {
    const refused: string[] = [];
    const sticker: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(given)) {
        if (value === null || value === undefined) continue;
        const read = valueOf(key, value, drawings);
        if ("value" in read) sticker[key] = read.value;
        else refused.push(`${key}: ${read.why}`);
    }
    if (given.draw === undefined || given.draw === null) {
        refused.push('draw: it is missing. Write "own:moon", for one');
    }
    return { sticker: sticker.draw === undefined ? undefined : sticker, refused };
}
