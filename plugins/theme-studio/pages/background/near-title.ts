// The title bar from close by: the field with the address, and the buttons of the window.

import {
    box,
    type Corners,
    cornered,
    disc,
    filled,
    inkOf,
    type Look,
    painted,
    path,
    roundOf,
} from "../../making/poster/look.ts";
import { sign } from "../../making/poster/signs.ts";
import { folderAt, HIGH, lineOf, WIDE, word } from "./near.ts";

/** How high the title bar is. */
export const TITLE = 28;

/** The color in the first corner of a title bar. */
export const titleCorner = ({ seen }: Look): string => seen.title;

/** The title bar, and what is seen below it of the files. */
export const titleNear = (look: Look): string => closeTo(look, 1.6, WIDE / 1.6);

/** The field with the address, and what is seen below it. The buttons of the window are beyond the picture. */
export const addressNear = (look: Look): string => closeTo(look, 2.4, WIDE);

/** The start of the title bar, so many `times` as large as on a window that ends at `end`. */
function closeTo(look: Look, times: number, end: number): string {
    const { seen } = look;
    const [wide, high] = [WIDE / times, HIGH / times];
    const corners: Corners = [roundOf(look, "Sheet", 10, 20), 0, 0, 0];
    const drawn = [
        box(0, 0, wide, high, 0, painted(look, seen.window)),
        box(0, 0, wide, TITLE, 0, painted(look, seen.title)),
        titleOf(look, 7, 82, end),
        path(cornered({ x: 7, y: TITLE, wide, high }, corners), `${painted(look, seen.sheet)} ${lineOf(look)}`),
        folderAt(look, 17, TITLE + 11, 30),
        box(55, TITLE + 17, 44, 9, 4.5, filled(inkOf(look, seen.sheet))),
        word(55, TITLE + 34, 60, seen.quiet, 0.6),
    ];
    return `<g transform="scale(${times})">${drawn.join("")}</g>`;
}

/** The field with the address, which begins at `x`, and the buttons of the window, which ends at `end`. */
export const titleOf = (look: Look, x: number, wide: number, end: number): string =>
    addressOf(look, look.seen.title, x, 5, wide) + buttonsOf(look, end);

/** The field with the address, from (x, y) on and on this ground. */
export function addressOf(look: Look, ground: string, x: number, y: number, wide: number): string {
    const { style } = look;
    const ink = inkOf(look, ground);
    const high = 18;
    const round = style.address === "pill" ? high / 2 : roundOf(look, "Controls", 6, 9);
    const fields: Readonly<Record<string, string>> = {
        line: path(`M${x} ${y + high}h${wide}`, `stroke="${ink}" stroke-width="1.5" stroke-opacity="0.5"`),
        plain: "",
    };
    const field = fields[style.address] ?? box(x, y, wide, high, round, `${filled(ink, 0.08)} ${lineOf(look)}`);
    return field + word(x + 9, y + 9, 24, ink, 0.4) + word(x + 41, y + 9, 34, ink);
}

/** The buttons of a window that ends at `end`. */
export function buttonsOf(look: Look, end: number): string {
    const { seen, style } = look;
    const ink = inkOf(look, seen.title);
    const all = [
        ["least", "yellow"],
        ["most", "green"],
        ["close", "red"],
    ] as const;
    const drawn = all.map(([name, color], at) =>
        style.buttons === "dots"
            ? disc(end - 43 + at * 15, TITLE / 2, 4.5, filled(seen[color]))
            : sign(name, end - 45 + at * 17, TITLE / 2, 11, ink, 0.9, 2.4),
    );
    return drawn.join("");
}
