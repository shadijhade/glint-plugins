// Parts of Glint's window from close by, in the look of a theme. In a small window of all of Glint they would be too small
// to be told apart.

import { app } from "glint";
import { contrast, middle, mixed } from "../../making/color.ts";
import { folder } from "../../making/poster/folders.ts";
import {
    box,
    filled,
    type Look,
    lookOf,
    n,
    painted,
    path,
    RESTS,
    type Room,
    shadow,
    stroked,
} from "../../making/poster/look.ts";
import { paletteOf, type Seen, type Theme } from "../../making/theme.ts";

/** How large such a drawing is. It has the shape that a small window has. */
export const [WIDE, HIGH] = [240, 150];

/** How much of the text's color there is in a line, by how plain the lines of a theme are, and how wide that is. */
const LINES: Readonly<Record<string, readonly [much: number, wide: number]>> = {
    none: [0, 0],
    soft: [0.18, 1.4],
    clear: [0.34, 1.6],
    bold: [0.92, 2.6],
};

/** The look of `theme`, whose colors are `seen` that way, to be drawn from close by. */
export function lookAt(theme: Theme, seen: Seen): Look {
    const look = lookOf(theme, seen);
    const { line, selection } = paletteOf(theme, look.isDark);
    const { lines, marks, tones } = look.style;
    const chosen = middle(seen.selection);
    return {
        ...look,
        // Colors that are softer in the theme are so already.
        style: { ...look.style, tones: tones === "pastel" || tones === "muted" ? "kinds" : tones },
        seen: {
            ...seen,
            line: line ?? mixed(seen.sheet, seen.text, LINES[lines][0]),
            selection:
                marks === "solid" ? seen.selection : mixed(seen.sheet, chosen, selection ? mostOf(chosen, seen) : 0.22),
        },
    };
}

/** How much of `color` there can be on the sheet for the text on it to be read. */
function mostOf(color: string, { sheet, text }: Seen): number {
    const steps = Array.from({ length: 20 }, (_, at) => 1 - at / 20);
    return steps.find((much) => contrast(mixed(sheet, color, much), text) >= 4.5) ?? 0.12;
}

/** What a line of the theme is drawn with, or nothing where it has none. */
export function lineOf({ seen, style }: Look): string {
    const [, wide] = LINES[style.lines];
    return wide > 0 ? stroked(seen.line, wide) : "";
}

/** Something that lies on another, or floats over it: its shadow, its ground and its edge. */
export function plate(look: Look, room: Room, round: number, fill: string, over = RESTS): string {
    const { x, y, wide, high } = room;
    return shadow(look, room, round, over) + box(x, y, wide, high, round, `${painted(look, fill)} ${lineOf(look)}`);
}

/** A line from left to right. */
export const rule = (look: Look, x: number, y: number, wide: number): string =>
    lineOf(look) && path(`M${n(x)} ${n(y)}h${n(wide)}`, lineOf(look));

/** `room` without the first `high` of it. */
export const below = (room: Room, high: number): Room => ({ ...room, y: room.y + high, high: room.high - high });

/** A word that is too small to be read, with its middle on the line `y`. */
export const word = (x: number, y: number, wide: number, color: string, much = 0.85): string =>
    box(x, y - 3.25, wide, 6.5, 3.25, filled(color, much));

/** `drawn`, whose middle is at `x`, so that it isn't turned round with the picture where one reads from the right. */
export const upright = (x: number, drawn: string): string =>
    app.isRightToLeft ? `<g transform="translate(${n(2 * x)} 0) scale(-1 1)">${drawn}</g>` : drawn;

/** A folder with its first corner at (x, y). */
export const folderAt = (look: Look, x: number, y: number, size: number): string =>
    upright(x + size / 2, folder(look, x, y, size));

/** `drawn` as an SVG. */
export function asSvg(look: Look, drawn: string): string {
    return (
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDE} ${HIGH}" width="${WIDE}" height="${HIGH}">` +
        `<defs>${[...look.defs.values()].join("")}</defs>` +
        drawn +
        `</svg>`
    );
}
