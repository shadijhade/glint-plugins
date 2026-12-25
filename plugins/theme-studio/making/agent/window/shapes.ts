// The few shapes that the parts of a window are made of: what is filled with a paint, the lines on it, and its shadow.

import {
    box,
    card,
    type Corners,
    cornered,
    filled,
    lined,
    type Look,
    n,
    painted,
    RESTS,
    type Room,
} from "../../poster/look.ts";
import type { Paint, Tone } from "./tones.ts";

/** How dark the shadow of what lies on the window is, and of what floats over it, in the light and in the dark. */
type Over = typeof RESTS;
const LIES: Over = { soft: [0.09, 0.4, 1.5, 2.4], deep: [0.2, 0.58, 6, 8], hard: 2 };
export const FLOATS: Over = { soft: [0.11, 0.44, 2, 3.4], deep: [0.24, 0.62, 7, 9], hard: 2 };

/** The same corner four times. */
export const fourOf = (round: number): Corners => [round, round, round, round];

/** What a shape is filled with. */
export const fillWith = ([color, much]: Paint): string => filled(color, much);

/** A line of this paint, along something or down it. */
export const lineAt = (x: number, y: number, wide: number, high: number, paint: Paint): string =>
    paint[1] > 0 ? box(x, y, wide, high, 0, fillWith(paint)) : "";

/** A line just inside the edge of a room. */
export function lineRound({ x, y, wide, high }: Room, round: number, [color, much]: Paint, thick = 1): string {
    if (much <= 0) return "";
    const by = thick / 2;
    return box(x + by, y + by, wide - thick, high - thick, Math.max(0, round - by), lined(color, thick, much));
}

/** A card without the edge that a poster's has: its shadow, as this theme has them, and its fill. */
export const lain = (look: Look, room: Room, round: number, paint: string, over = LIES): string =>
    card({ ...look, style: { ...look.style, lines: "none" } }, room, round, paint, over);

/** The way up one side of a tab that stands on y, over it and down again. */
interface Tab {
    readonly x: number;
    readonly right: number;
    readonly y: number;
    readonly round: number;
}

/** The way round a sheet, and round the tab that is a part of it, whose edge bends into the sheet's at its foot. */
export function sheetWay(room: Room, corners: Corners, tab?: Tab): string {
    if (!tab) return cornered(room, corners);
    const [a, b, c, d] = corners;
    const { x, y, wide, high } = room;
    const arc = (round: number, across: number, down: number, turns = 1) =>
        round > 0 ? `a${n(round)} ${n(round)} 0 0 ${turns} ${n(across)} ${n(down)}` : "";
    const r = tab.round;
    const foot = Math.max(0, r * 0.75 - 0.5);
    return (
        `M${n(x)} ${n(y + a)}${arc(a, a, -a)}H${n(tab.x - foot)}${arc(foot, foot, -foot, 0)}V${n(tab.y + r)}` +
        `${arc(r, r, -r)}H${n(tab.right - r)}${arc(r, r, r)}V${n(y - foot)}${arc(foot, foot, foot, 0)}` +
        `H${n(x + wide - b)}${arc(b, b, b)}` +
        `V${n(y + high - c)}${arc(c, -c, c)}H${n(x + d)}${arc(d, -d, -d)}Z`
    );
}

/** What marks a room as the one that is chosen: its fill alone, an outline, or a line at its edge. */
export function markedAt(look: Look, room: Room, tone: Tone, mark: Tone, paint: Paint, round: number, isTab = false) {
    const { x, y, wide, high } = room;
    const { marks } = look.style;
    if (marks === "solid") return box(x, y, wide, high, round, painted(look, mark.fill));
    if (marks === "outline") return lineRound(room, round, [tone.accent, 1], 1.25);
    const fill = box(x, y, wide, high, round, filled(paint[0], paint[1] * (marks === "line" ? 0.55 : 1)));
    if (marks !== "line") return fill;
    const line = isTab ? box(x + 10, y + high - 3, wide - 20, 3, 1.5, filled(tone.accent)) : "";
    return fill + (line || box(x, y + high * 0.2, 3, high * 0.6, 1.5, filled(tone.accent)));
}
