// What the parts of the window on a poster have in common: its measures, its small words, its tabs, and what marks a
// thing as selected.

import { middle } from "../color.ts";
import { folder } from "./folders.ts";
import { place } from "./icons.ts";
import { box, filled, inkOf, lined, type Look, painted, type Room, roundOf, selectionOf } from "./look.ts";
import { sign } from "./signs.ts";
import { say } from "./words.ts";

/** How high the title bar is, how wide the sidebar is, and how far islands are from each other. */
export const TITLE = 46;
export const RAIL = 206;
export const GAP = 8;

/** How round the window is. */
export const windowRound = (look: Look): number => roundOf(look, "Sheet", 9, 12);

/** The name of the folder that is open. It is written wherever the window has it. */
export const NAME = "Studio";

/** A word that is too small to be read, with its middle on the line `y`. */
export const bar = (x: number, y: number, wide: number, color: string, much: number): string =>
    box(x, y - 3.5, wide, 7, 3.5, filled(color, much));

/** The name of the open folder in the title bar or on its tab, with its middle on the line `y`. */
export const named = (look: Look, x: number, y: number, color: string): string =>
    say(NAME, x, y + 4.7, { size: 13.5, color, font: look.theme.font, weight: 600 });

/** What is on the tab of the open folder, which begins at `x`. */
export const tabIn = (look: Look, x: number, y: number, wide: number, color: string): string =>
    folder(look, x + 10, y - 9, 18) + named(look, x + 36, y, color) + sign("close", x + wide - 16, y, 12, color, 0.6);

/** What is on a tab that isn't open. */
export const tabBeside = (look: Look, x: number, y: number, ground: string): string =>
    place(look, x + 11, y - 8, 16, ["downloads", "green", "down"], ground) +
    bar(x + 36, y, 60, inkOf(look, ground), 0.42);

/** The color of what is written on something that is selected, on this ground. */
export function markInk(look: Look, ground: string): string {
    const { marks } = look.style;
    if (marks === "outline" || (marks !== "solid" && ground !== look.seen.sheet)) return inkOf(look, ground);
    return inkOf(look, selectionOf(look));
}

/** What marks a room as selected: its fill, a line round it, or one at its start. */
export function marked(look: Look, { x, y, wide, high }: Room, ground: string, round: number): string {
    const { seen, style } = look;
    const accent = middle(seen.accent);
    if (style.marks === "outline") return box(x + 0.75, y + 0.75, wide - 1.5, high - 1.5, round, lined(accent, 1.5));
    const isBeside = ground !== seen.sheet && style.marks !== "solid";
    const much = style.marks === "line" ? 0.55 : 1;
    const fill = isBeside ? filled(inkOf(look, ground), 0.1) : painted(look, selectionOf(look), much);
    const line = style.marks === "line" ? box(x, y + high * 0.18, 3, high * 0.64, 1.5, filled(accent)) : "";
    return box(x, y, wide, high, round, fill) + line;
}
