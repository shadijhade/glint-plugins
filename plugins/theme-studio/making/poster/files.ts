// What is on the sheet of the window on a poster: the head, a list of files, and the toolbar.

import { inkOn } from "../check.ts";
import { readable } from "../color.ts";
import { folder } from "./folders.ts";
import { headOf } from "./head.ts";
import { page } from "./icons.ts";
import {
    box,
    card,
    cornered,
    type Corners,
    edgeOf,
    filled,
    FLOATS,
    inkOf,
    isBarInRows,
    lined,
    type Look,
    n,
    painted,
    path,
    type Room,
    roundOf,
} from "./look.ts";
import { bar, marked, markInk } from "./parts.ts";
import { type Sign, sign } from "./signs.ts";
import { stickersOn } from "./stickers.ts";
import { say } from "./words.ts";

/** What is on a sheet with these corners. */
export function filesOf(look: Look, sheet: Room, [a, b, c, d]: Corners): string {
    const { style, seen } = look;
    const isTop = style.bar === "top";
    // It can be over all of the window, under the address.
    const isAway = isBarInRows(look);
    const high = isAway ? 0 : style.barShape === "strip" ? 42 : 54;
    const [top, foot] = [sheet.y + (isTop ? high : 0), sheet.y + sheet.high - (isTop ? 0 : high)];
    const head = headOf(look, { ...sheet, y: top }, isTop && !isAway ? [0, 0, 0, 0] : [a, b, 0, 0]);
    return (
        stickersOn(look, "files", sheet, seen.sheet) +
        head.drawn +
        listOf(look, { ...sheet, y: head.foot, high: foot - head.foot }) +
        (isAway
            ? ""
            : toolbarOf(look, { ...sheet, y: isTop ? sheet.y : foot, high }, isTop ? [a, b, 0, 0] : [0, 0, c, d]))
    );
}

// ---------------------------------------------------------------------------------------------------- List

/** What is in the folder. */
interface File {
    name: string;
    kind: string;
    /** The color and the sign of its kind. A folder has a picture of its own. */
    key: string;
    mark: Sign;
    /** How long its date and its size are. */
    date: number;
    size: number;
}

const FILES: readonly File[] = [
    { name: "Atlas", kind: "folder", key: "folder", mark: "new", date: 84, size: 0 },
    { name: "Harbor", kind: "folder", key: "folder", mark: "new", date: 70, size: 0 },
    { name: "Nimbus", kind: "folder", key: "folder", mark: "new", date: 92, size: 0 },
    { name: "Bay at dawn.jpg", kind: "image", key: "blue", mark: "image", date: 78, size: 40 },
    { name: "Brief.docx", kind: "document", key: "blue", mark: "text", date: 88, size: 30 },
    { name: "Budget.xlsx", kind: "sheet", key: "green", mark: "grid", date: 74, size: 44 },
    { name: "Intro.mp4", kind: "video", key: "purple", mark: "film", date: 80, size: 36 },
    { name: "Mixtape.mp3", kind: "audio", key: "pink", mark: "note", date: 72, size: 30 },
    { name: "site.ts", kind: "code", key: "teal", mark: "code", date: 90, size: 38 },
    { name: "Sources.zip", kind: "archive", key: "orange", mark: "pack", date: 68, size: 42 },
    { name: "Terms.pdf", kind: "pdf", key: "red", mark: "text", date: 82, size: 34 },
];
/** The one of them that is selected. */
const SELECTED = 3;

/** Where the dates begin and where the sizes end. */
interface Columns {
    dates: number;
    sizes: number;
}

/** As many of the files as there is room for, under the names of the columns. */
function listOf(look: Look, { x, y, wide, high }: Room): string {
    const { seen, style } = look;
    const step = { compact: 29, regular: 33, roomy: 39 }[style.density as string]! + (style.rows === "cards" ? 4 : 0);
    const columns = { dates: x + wide * 0.54, sizes: x + wide - 18 };
    // On a sheet that goes on under the edge of the window, so do the files.
    const goesOn = style.bar === "top" && ["open", "joined"].includes(style.sheet);
    const count = (goesOn ? Math.ceil : Math.floor)((high - 32) / step);
    const rows = FILES.slice(0, count).map((file, nth) =>
        rowOf(look, file, nth, { x: x + 7, y: y + 32 + nth * step, wide: wide - 14, high: step }, columns),
    );
    return [
        bar(x + 15, y + 16, 40, seen.text, 0.6),
        bar(columns.dates, y + 16, 56, seen.quiet, 0.6),
        bar(columns.sizes - 32, y + 16, 32, seen.quiet, 0.6),
        path(`M${n(x)} ${n(y + 30.5)}H${n(x + wide)}`, lined(seen.line, style.lines === "bold" ? 2 : 1)),
        ...rows,
    ].join("");
}

/** One of the files: its picture and its name, its date and its size. */
function rowOf(look: Look, file: File, nth: number, row: Room, { dates, sizes }: Columns): string {
    const { seen, style, theme } = look;
    const isSelected = nth === SELECTED;
    const ground = style.rows === "cards" ? seen.card : seen.sheet;
    const ink = isSelected ? markInk(look, seen.sheet) : readable(seen[inkOn(seen, ground)], [ground]);
    const faint = isSelected ? ink : readable(seen.quiet, [ground], 3);
    const [x, middle] = [row.x + 7, row.y + row.high / 2];
    return [
        behindRow(look, nth, row, ink),
        file.kind === "folder"
            ? folder(look, x, middle - 10, 20)
            : page(look, x, middle - 10, 20, file.kind, file.key, file.mark),
        say(file.name, x + 29, middle + 4.9, { size: 14, color: ink, font: theme.font }),
        bar(dates, middle, file.date, faint, 0.5),
        file.size ? bar(sizes - file.size, middle, file.size, faint, 0.5) : "",
    ].join("");
}

/** What is behind a file: a card, a stripe or a line, and what marks it as selected. */
function behindRow(look: Look, nth: number, { x, y, wide, high }: Room, ink: string): string {
    const { seen, style, theme } = look;
    const [isCard, isSelected] = [style.rows === "cards", nth === SELECTED];
    const round = roundOf(look, "Rows", 6);
    const inner = isCard ? { x, y: y + 2, wide, high: high - 4 } : { x, y: y + 0.5, wide, high: high - 1 };
    const isStriped = theme.stripes && nth % 2 === 1 && !isCard && !isSelected;
    const fill = isCard ? `${filled(seen.card)} ${edgeOf(look)}` : filled(ink, 0.04);
    return [
        isCard || isStriped ? box(x, inner.y, wide, inner.high, round, fill) : "",
        isSelected ? marked(look, inner, seen.sheet, round) : "",
        style.rows === "ruled" ? path(`M${n(x)} ${n(y + high)}H${n(x + wide)}`, lined(seen.line, 1, 0.8)) : "",
    ].join("");
}

// ---------------------------------------------------------------------------------------------------- Toolbar

/** The signs on the toolbar. Before those that say so there is a line. */
const TOOLS: readonly (readonly [name: Sign, isApart: boolean])[] = [
    ["new", false],
    ["cut", true],
    ["copy", false],
    ["paste", false],
    ["name", false],
    ["bin", false],
    ["view", true],
];

/** What the toolbar is filled with. */
export function barFillOf({ seen, style }: Look): string {
    const isOwn = seen.toolbar !== seen.sheet && seen.toolbar !== seen.panel;
    const fills: Readonly<Record<string, string>> = { accent: seen.accent, ink: seen.text };
    return fills[style.barFill] ?? (isOwn ? seen.toolbar : seen.panel);
}

/** The toolbar in a room as wide as what it is on: a strip of that, an island, or only the signs. */
export function toolbarOf(look: Look, room: Room, corners: Corners): string {
    const { seen, style } = look;
    const { x, y, wide, high } = room;
    const fill = barFillOf(look);
    const across = TOOLS.reduce((sum, [, isApart]) => sum + (isApart ? 47 : 32), 14);
    const ends: Readonly<Record<string, number>> = { start: x + 10, end: x + wide - across - 10 };
    const left = ends[style.barAlign] ?? x + (wide - across) / 2;
    const island = { x: left, y: y + high / 2 - 20, wide: across, high: 40 };
    const signs = (ground: string) => toolsOf(left + 7, y + high / 2, inkOf(look, ground));
    // The rows under a title bar have its color already.
    if (style.barShape === "strip") return (isBarInRows(look) ? "" : stripOf(look, room, corners, fill)) + signs(fill);
    if (style.barShape !== "flat") {
        return card(look, island, roundOf(look, "Bar", 10, 20), painted(look, fill), FLOATS) + signs(fill);
    }
    if (fill === seen.panel) return signs(seen.sheet);
    return box(left, island.y, across, 40, roundOf(look, "Bar", 10, 20), painted(look, fill)) + signs(fill);
}

/** A strip from one side of the sheet to the other, with a line at the side of the files. */
function stripOf(look: Look, room: Room, corners: Corners, fill: string): string {
    const edge = edgeOf(look);
    const y = look.style.bar === "top" ? room.y + room.high : room.y;
    const line = edge && path(`M${n(room.x)} ${n(y)}H${n(room.x + room.wide)}`, edge);
    return path(cornered(room, corners), painted(look, fill)) + line;
}

/** The signs from `x` on, with their middle on the line `y`. */
function toolsOf(x: number, y: number, ink: string): string {
    let at = x;
    const signs = TOOLS.map(([name, isApart]) => {
        const line = isApart ? path(`M${n(at + 7.5)} ${n(y - 10)}v20`, lined(ink, 1, 0.25)) : "";
        at += isApart ? 47 : 32;
        return line + sign(name, at - 16, y, 18, ink, ["new", "view"].includes(name) ? 1 : 0.72);
    });
    return signs.join("");
}
