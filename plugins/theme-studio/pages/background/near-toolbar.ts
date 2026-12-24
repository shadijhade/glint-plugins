// The toolbar from close by: an island, a strip or only its signs, in a row of its own over the files or under them.

import {
    box,
    type Corners,
    cornered,
    FLOATS,
    inkOf,
    type Look,
    painted,
    path,
    type Room,
    roundOf,
} from "../../making/poster/look.ts";
import { type Sign, sign } from "../../making/poster/signs.ts";
import { below, HIGH, plate, rule, upright, WIDE, word } from "./near.ts";
import { rowsOf } from "./near-rows.ts";

/** The signs on it, and how long the word next to each is where it has one. */
const TOOLS: readonly (readonly [Sign, number])[] = [
    ["new", 24],
    ["cut", 0],
    ["copy", 0],
    ["bin", 0],
    ["view", 18],
];

/** How much room a sign has, how high the toolbar's row is, and how much air there is in it over and under an island. */
const STEP = 18;
export const ROW = 30;
const AIR = 3;

/** How much larger the toolbar is alone than in a window. */
const TIMES = 1.35;

/** The files with the toolbar, as wide as the picture. */
export function toolbarNear(look: Look): string {
    const { seen, style } = look;
    const isCard = style.sheet === "islands";
    const inset = isCard ? 7 : 0;
    const { files, bar } = shared(look, { x: inset, y: 0, wide: WIDE - 2 * inset, high: HIGH }, TIMES);
    const round = isCard ? roundOf(look, "Sheet", 10, 20) : 0;
    // The card goes on beyond the picture where the toolbar isn't.
    const card = { ...files, y: files.y - (style.bar === "top" ? 0 : 20), high: files.high + 20 };
    return [
        box(0, 0, WIDE, HIGH, 0, painted(look, underOf(look))),
        isCard ? plate(look, card, round, seen.sheet) : "",
        rowsOf(look, below(files, 3)),
        toolbarOf(look, bar, [round, round, round, round], TIMES),
    ].join("");
}

/** The color in the first corner of the files with the toolbar. */
export const toolbarCorner = (look: Look): string =>
    look.style.bar === "top" && look.style.barShape === "strip" ? groundOf(look) : underOf(look);

/** What the toolbar is on: the sheet, or the window where the parts lie on it as cards or where there is no sheet. */
const underOf = ({ seen, style }: Look): string =>
    style.sheet === "islands" || style.sheet === "open" ? seen.window : seen.sheet;

/** What is behind its signs. A flat one has a ground of its own only where a color is chosen for it. */
export function groundOf(look: Look): string {
    const { seen, style } = look;
    if (style.barFill === "accent") return seen.accent;
    if (style.barFill === "ink") return seen.text;
    if (style.barShape === "flat") return underOf(look);
    return seen.toolbar !== seen.sheet ? seen.toolbar : seen.panel;
}

/** How the files and the toolbar share a `room`. The toolbar is `times` as high as in a window. */
export function shared(look: Look, room: Room, times = 1): { readonly files: Room; readonly bar: Room } {
    const high = ROW * times;
    const rest = { ...room, high: room.high - high };
    return look.style.bar === "top"
        ? { bar: { ...room, high }, files: { ...rest, y: room.y + high } }
        : { bar: { ...room, y: room.y + rest.high, high }, files: rest };
}

/**
 * The toolbar in its row. `corners` are those of what the files are on, which a strip has where it is at that end. Without
 * them a strip is only its signs: its ground is there already.
 */
export function toolbarOf(look: Look, row: Room, corners?: Corners, times = 1): string {
    const { style } = look;
    const ground = groundOf(look);
    const room = { ...row, y: row.y + AIR * times, high: row.high - 2 * AIR * times };
    const hasWords = style.barWords !== "icons" && room.wide > 200;
    const wide = TOOLS.reduce((sum, [, long]) => sum + (STEP + (hasWords && long ? long + 6 : 0)) * times, 8 * times);
    const places: Readonly<Record<string, number>> = { start: room.x + 7, end: room.x + room.wide - wide - 7 };
    const island: Room = { ...room, x: places[style.barAlign] ?? room.x + (room.wide - wide) / 2, wide };
    const signs = toolsOf(look, island, ground, hasWords, times);
    const paint = painted(look, ground);
    if (style.barShape === "strip") {
        if (!corners) return signs;
        if (style.sheet === "islands") return plate(look, room, corners[0], ground) + signs;
        const line = rule(look, row.x, style.bar === "top" ? row.y + row.high : row.y, row.wide);
        const [first, second, third, last] = corners;
        const own: Corners = style.bar === "top" ? [first, second, 0, 0] : [0, 0, third, last];
        return path(cornered(row, own), paint) + line + signs;
    }
    if (style.barShape === "flat") {
        const isBare = ground === underOf(look);
        return (isBare ? "" : box(island.x, room.y, wide, room.high, roundOf(look, "Bar", 9, 14), paint)) + signs;
    }
    return plate(look, island, roundOf(look, "Bar", 9, 14) * times, ground, FLOATS) + signs;
}

/** The signs from left to right, with their words where there is room for them. */
function toolsOf(look: Look, room: Room, ground: string, hasWords: boolean, times: number): string {
    const ink = inkOf(look, ground);
    const y = room.y + room.high / 2;
    let x = room.x + 4 * times;
    return TOOLS.map(([name, long]) => {
        const middle = x + (STEP / 2) * times;
        const drawn = upright(middle, sign(name, middle, y, 12.5 * times, ink, 0.95, 2.2));
        x += STEP * times;
        if (!hasWords || !long) return drawn;
        const said = word(x, y, long * times, ink, 0.6);
        x += (long + 6) * times;
        return drawn + said;
    }).join("");
}
