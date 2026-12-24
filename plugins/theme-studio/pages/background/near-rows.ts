// A few files in rows from close by, as many as there is room for.

import { type Look, type Room, roundOf } from "../../making/poster/look.ts";
import { marked, markInk } from "../../making/poster/parts.ts";
import { folderAt, HIGH, word } from "./near.ts";

/** How high a row is, by how much air there is in the window. */
const STEPS: Readonly<Record<string, number>> = { compact: 17, regular: 21, roomy: 27 };

/** How long the names are. */
const NAMES = [32, 48, 40, 54, 36, 44, 30, 50];

/** Folders in rows from the top of `room` on. The second is selected, where there is room for two. */
export function rowsOf(look: Look, { x, y, wide, high }: Room): string {
    const step = STEPS[look.style.density];
    // Where the files go on below the picture, a part of a row is seen there.
    const count = y + high < HIGH ? Math.floor((high + 2) / step) : Math.ceil(high / step);
    const selected = Math.min(1, count - 1);
    const rows = NAMES.slice(0, count).map((long, nth) =>
        rowOf(look, long, nth === selected, { x: x + 7, y: y + 2 + nth * step, wide: wide - 14, high: step - 2 }),
    );
    return rows.join("");
}

function rowOf(look: Look, long: number, isSelected: boolean, room: Room): string {
    const { seen } = look;
    const ink = isSelected ? markInk(look, seen.sheet) : seen.text;
    const y = room.y + room.high / 2;
    return [
        isSelected ? marked(look, room, seen.sheet, roundOf(look, "Rows", 6)) : "",
        folderAt(look, room.x + 6, y - 6.5, 13),
        word(room.x + 25, y, long, ink),
        word(room.x + room.wide - 33, y, 25, ink, 0.35),
    ].join("");
}
