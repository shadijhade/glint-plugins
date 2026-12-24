// Files from close by: a few in rows and as tiles, and their pictures alone.

import { middle, mixed, readable } from "../../making/color.ts";
import { folder } from "../../making/poster/folders.ts";
import { page } from "../../making/poster/icons.ts";
import { box, disc, filled, lined, type Look, painted, path, type Room, roundOf } from "../../making/poster/look.ts";
import { marked, markInk } from "../../making/poster/parts.ts";
import type { Sign } from "../../making/poster/signs.ts";
import { HIGH, lineOf, plate, rule, upright, WIDE, word } from "./near.ts";

/** A file: its kind, the color and the sign of that, and how long its name is and its size. */
type File = readonly [kind: string, key: string, mark: Sign, name: number, size: number];

const FOLDER: File = ["folder", "folder", "new", 38, 0];
const IMAGE: File = ["image", "blue", "image", 52, 18];
const SHEET: File = ["sheet", "green", "grid", 40, 13];
const VIDEO: File = ["video", "purple", "film", 46, 20];
const AUDIO: File = ["audio", "orange", "note", 40, 14];
const PDF: File = ["pdf", "red", "text", 44, 16];

/** How wide the rows are, and how high the names of their columns stand over them. */
const ROWS = 140;
const NAMES = 17;

/** The color in the first corner of {@link filesNear} and of {@link iconsNear}. */
export const filesCorner = ({ seen }: Look): string => seen.sheet;

/** Files in rows, and next to them files as tiles. */
export function filesNear(look: Look): string {
    const { seen } = look;
    const high = (HIGH - NAMES) / 4;
    const rows = [FOLDER, IMAGE, VIDEO, PDF].map((file, nth) =>
        rowOf(look, file, nth, { x: 6, y: NAMES + nth * high, wide: ROWS - 12, high }),
    );
    return [
        box(0, 0, WIDE, HIGH, 0, painted(look, seen.sheet)),
        word(13, 9, 24, seen.quiet, 0.7) + word(ROWS - 34, 9, 18, seen.quiet, 0.5),
        rule(look, 0, NAMES, ROWS),
        ...rows,
        tilesOf(look, { x: ROWS + 4, y: 4, wide: WIDE - ROWS - 10, high: HIGH - 8 }),
    ].join("");
}

/** The pictures of files of six kinds. */
export function iconsNear(look: Look): string {
    const drawn = [FOLDER, IMAGE, SHEET, VIDEO, AUDIO, PDF].map((file, nth) => {
        const [x, y] = [44 + (nth % 3) * 76, 40 + Math.floor(nth / 3) * 70];
        return iconOf(look, file, x, y, file === FOLDER ? 62 : 55);
    });
    return box(0, 0, WIDE, HIGH, 0, painted(look, look.seen.sheet)) + drawn.join("");
}

/** The picture of a file with its middle at (x, y). */
function iconOf(look: Look, [kind, key, mark]: File, x: number, y: number, size: number): string {
    const [left, top] = [x - size / 2, y - size / 2];
    return upright(x, kind === "folder" ? folder(look, left, top, size) : page(look, left, top, size, kind, key, mark));
}

/** What the name of a file is written in: some themes give it the color of its kind. */
function nameOf({ seen, style }: Look, [kind, key]: File, ground: string): string {
    const isColored = style.names === "kinds" || (style.names === "folders" && kind === "folder");
    return readable(isColored ? seen[key] : seen.text, [ground], 4.5);
}

/** A file in a row. The second one is selected. */
function rowOf(look: Look, file: File, nth: number, { x, y, wide, high }: Room): string {
    const { seen, style, theme } = look;
    const [isCard, isSelected] = [style.rows === "cards", nth === 1];
    const inner: Room = isCard ? { x, y: y + 3, wide, high: high - 6 } : { x, y: y + 1, wide, high: high - 2 };
    const round = roundOf(look, "Rows", 6);
    const ground = isCard ? seen.card : seen.sheet;
    const name = isSelected ? markInk(look, seen.sheet) : nameOf(look, file, ground);
    const at = y + high / 2;
    const isStriped = theme.stripes && nth % 2 === 0 && !isCard;
    return [
        isCard ? box(x, inner.y, wide, inner.high, round, `${filled(ground)} ${lineOf(look)}`) : "",
        isStriped ? box(x, inner.y, wide, inner.high, round, filled(seen.text, 0.08)) : "",
        isSelected ? marked(look, inner, seen.sheet, round) : "",
        style.rows === "ruled" ? rule(look, x, y + high, wide) : "",
        iconOf(look, file, x + 16, at, 20),
        word(x + 32, at, file[3], name),
        file[4] ? word(x + wide - 7 - file[4], at, file[4], isSelected ? name : seen.quiet, 0.5) : "",
    ].join("");
}

/** A photo and a folder as tiles, one over the other. The folder is selected. */
function tilesOf(look: Look, { x, y, wide, high }: Room): string {
    const each = high / 2;
    return [IMAGE, FOLDER].map((file, nth) => tileOf(look, file, { x, y: y + nth * each, wide, high: each })).join("");
}

function tileOf(look: Look, file: File, room: Room): string {
    const { seen, style } = look;
    const isPrint = style.tiles === "polaroid";
    const isCard = isPrint || style.tiles === "card";
    const isSelected = file === FOLDER;
    const inner: Room = { x: room.x + 2, y: room.y + 2, wide: room.wide - 4, high: room.high - 4 };
    const round = isPrint ? 1.5 : roundOf(look, "Rows", 8);
    const [center, foot] = [room.x + room.wide / 2, room.y + 49];
    const ground = isCard ? seen.card : seen.sheet;
    const name = isSelected ? markInk(look, seen.sheet) : nameOf(look, file, ground);
    return [
        isPrint ? plate(look, inner, round, seen.card) : "",
        isCard && !isPrint
            ? box(inner.x, inner.y, inner.wide, inner.high, round, `${filled(ground)} ${lineOf(look)}`)
            : "",
        isSelected ? marked(look, inner, seen.sheet, round) : "",
        style.tiles === "shelf" ? shelfOf(look, room, foot) : "",
        isSelected
            ? iconOf(look, file, center, foot - 19, 44)
            : photo(look, { x: center - 29, y: foot - 39, wide: 58, high: 39 }),
        word(center - 17, room.y + room.high - 11, 34, name),
    ].join("");
}

/** The board that the pictures of a row stand on, with their feet at `y`. */
function shelfOf(look: Look, { x, wide }: Room, y: number): string {
    const { seen, isDark } = look;
    const board = mixed(seen.sheet, seen.text, isDark ? 0.42 : 0.34);
    return (
        box(x - 4, y - 1, wide + 10, 4.5, 0, filled(board)) +
        box(x - 4, y + 3.5, wide + 10, 3, 0, filled("#000000", 0.14))
    );
}

/** A photo in the colors of the theme: the sun over two hills. */
function photo(look: Look, { x, y, wide, high }: Room): string {
    const { seen, style } = look;
    const accent = middle(seen.accent);
    const [far, near] = [mixed(accent, seen.text, 0.25), mixed(accent, "#000000", 0.45)];
    const foot = y + high;
    return [
        box(
            x,
            y,
            wide,
            high,
            style.tiles === "polaroid" ? 0 : roundOf(look, "Controls", 4, 8),
            filled(mixed(accent, "#ffffff", 0.62)),
        ),
        disc(x + wide * 0.68, y + high * 0.36, 5.5, filled("#ffffff", 0.9)),
        path(`M${x} ${foot - 9}l${wide * 0.3} -15l${wide * 0.35} 17h${wide * 0.35}V${foot}H${x}z`, filled(far, 0.7)),
        path(
            `M${x} ${foot}V${foot - 6}l${wide * 0.42} 1l${wide * 0.3} -11l${wide * 0.28} 8V${foot}z`,
            filled(near, 0.85),
        ),
        style.lines === "bold" ? box(x, y, wide, high, 0, lined(seen.line, 1.5)) : "",
    ].join("");
}
