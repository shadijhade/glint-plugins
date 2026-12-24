// Where the parts of a window are, in the pixels of Glint's own window, and how words are written on them.

import { drawingFor } from "../../poster/drawings.ts";
import { type Corners, type Look, type Room, roundOf } from "../../poster/look.ts";
import { say, wideOf } from "../../poster/words.ts";
import type { Frame } from "./frame.ts";
import { coverOf } from "./tones.ts";

/** How high the title bar is, how wide the sidebar, and how far islands are from each other. */
export const TITLE = 48;
export const RAIL = 240;
export const GAP = 8;
/** How high the row of the toolbar is where that floats, and where it is flat or goes from side to side. */
const [DOCK, FLAT] = [52, 44];
/** The foot of the window while the toolbar is over the files. */
const FOOT = 36;

/** How much higher or lower a row is. */
const AIR: Readonly<Record<string, number>> = { compact: -4, regular: 0, roomy: 6 };
export const rowOf = ({ style }: Look, usual: number): number => usual + (AIR[style.density] ?? 0);

/** How round an end is that is half a circle as Glint comes. */
export function pillOf(look: Look, part: string): number {
    const corners = look.style[`corner${part}`] || look.style.corners;
    return corners === "square" ? 0 : corners === "slight" ? 4 : 999;
}

/** How round the sheet is, and what is as large as it. */
export const sheetRound = (look: Look): number => roundOf(look, "Sheet", 10, 20);

/** Whether there is a picture for the head where that has one behind it. */
export const hasBanner = (look: Look): boolean =>
    drawingFor(look, "head") !== undefined || (look.style.scene !== "none" && look.style.sceneStrength > 0);

/** What is behind the head: one with a scene and nothing to show there has a wash. */
export function behindHead(look: Look): string {
    const cover = coverOf(look);
    return cover === "scene" && !hasBanner(look) ? "wash" : cover;
}

/** Where the parts beside the sidebar are. */
export interface Layout {
    readonly rail: Room;
    readonly sheet: Room;
    readonly corners: Corners;
    /** Where the row of tabs begins. */
    readonly tabs: { readonly x: number; readonly y: number };
    readonly bar: Room;
    /** The files with their head. */
    readonly files: Room;
    /** The middle of the line of words at the foot. */
    readonly words: number;
}

export function layoutOf({ look, wide, high }: Frame): Layout {
    const { style } = look;
    const isApart = style.sheet === "islands";
    const isTop = style.bar === "top";
    const isLeft = style.sidebar !== "end";
    const [near, far] = isApart ? [GAP / 2, GAP] : [0, style.sheet === "card" ? GAP : 0];
    const [x, right] = isLeft ? [RAIL + near, wide - far] : [far, wide - RAIL - near];
    const isStrip = style.barShape === "strip";
    const air = isApart && isStrip ? GAP : 0;
    const bar = isStrip || (isTop && style.barShape === "flat") ? FLAT : DOCK;
    const over = isTop ? bar + air : 0;
    const under = isTop ? FOOT : bar + air * 2;
    const row = style.tabs === "sidebar" ? 0 : rowOf(look, 30) + (style.tabs === "folder" ? 0 : 4);
    // A tab that is a part of the files' island is right over it.
    const isBarFirst = isApart && style.tabs === "folder";
    const foot = high - (isApart ? 0 : far);
    const top = TITLE + row + (isApart ? over : 0);
    const bottom = foot - (isApart ? under : 0);
    const round = sheetRound(look);
    const joined: Corners = isLeft ? [round, 0, 0, 0] : [0, round, 0, 0];
    const all: Corners = [round, round, round, round];
    const inner = isApart ? 0 : 1;
    const barTop = isTop ? TITLE + (isBarFirst ? 0 : row) : foot - under + air;
    return {
        rail: { x: isLeft ? 0 : wide - RAIL, y: TITLE, wide: RAIL, high: high - TITLE },
        sheet: { x, y: top, wide: right - x, high: bottom - top },
        corners: ["card", "islands"].includes(style.sheet) ? all : style.sheet === "open" ? [0, 0, 0, 0] : joined,
        tabs: { x: isLeft ? RAIL + near : 0, y: TITLE + (isBarFirst ? over : 0) },
        bar: { x, y: barTop, wide: right - x, high: bar },
        files: { x, y: top + over * inner, wide: right - x, high: bottom - top - (over + under) * inner },
        words: isTop ? foot - FOOT / 2 : foot - under + air + bar / 2,
    };
}

// ----------------------------------------------------------------------------------------------------------- Words

/** How heavy text is, what stands out in it a little, and what stands out. */
const WEIGHTS: Readonly<Record<string, readonly [number, number, number]>> = {
    regular: [400, 500, 600],
    semibold: [600, 700, 700],
    bold: [700, 700, 700],
};
export const weightsOf = ({ theme }: Look): readonly [number, number, number] =>
    WEIGHTS[theme.textWeight ?? "regular"] ?? WEIGHTS.regular;

/** Words of a window: what they are and in which part, the room of their letters, and their color. */
export interface Written {
    readonly text: string;
    readonly part: string;
    readonly room: Room;
    readonly color: string;
    readonly size: number;
    readonly weight: number;
}

/** The words that are left out of a picture and only noted, by what is drawn once for it. */
const UNSAID = new WeakMap<Look["defs"], { part: string; readonly words: Written[] }>();

/** Has the words of a picture left out, and gives the list in which each is noted instead. */
export function unsaid({ defs }: Look): readonly Written[] {
    const noted = { part: "", words: [] };
    UNSAID.set(defs, noted);
    return noted.words;
}

/** Draws a part of the window. What words of it are noted belong to that. */
export function partOf({ look }: Frame, part: string, draw: () => string): string {
    const noted = UNSAID.get(look.defs);
    if (noted) noted.part = part;
    return draw();
}

/** How words are written: in this size and color, and in no more than this room. */
interface Words {
    readonly size?: number;
    readonly color: string;
    readonly weight?: number;
    readonly font?: string;
    readonly at?: "left" | "middle" | "right";
    readonly room?: number;
}

/** How wide `text` is. */
export function wideIn(look: Look, text: string, size: number, weight?: number, font = look.theme.font): number {
    return wideOf(text, font, weight ?? weightsOf(look)[0]) * size;
}

/** `text` with the middle of its line at y. What there is no room for is left out. */
export function writeAt(look: Look, text: string, x: number, y: number, words: Words): string {
    const { size = 14, color, weight = weightsOf(look)[0], font = look.theme.font, at, room } = words;
    let shown = text;
    while (room !== undefined && shown.length > 1 && wideIn(look, shown, size, weight, font) > room) {
        shown = `${shown
            .replace(/\u2026$/, "")
            .slice(0, -1)
            .trimEnd()}\u2026`;
        if (shown.length <= 2) break;
    }
    const noted = UNSAID.get(look.defs);
    if (!noted) return say(shown, x, y + size * 0.36, { size, color, weight, font, at });
    const wide = wideIn(look, shown, size, weight, font);
    const left = at === "middle" ? x - wide / 2 : at === "right" ? x - wide : x;
    const letters = { x: left, y: y - size * 0.36, wide, high: size * 0.72 };
    noted.words.push({ text: shown, part: noted.part, room: letters, color, size, weight });
    return "";
}
