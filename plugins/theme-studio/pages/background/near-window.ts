// Glint's window from close by, with little on it: where its parts are, what is round, what has lines, and what lies on
// what.

import {
    box,
    type Corners,
    cornered,
    filled,
    hasRows,
    inkOf,
    isBarInRows,
    isOnCards,
    type Look,
    n,
    painted,
    path,
    type Room,
    roundOf,
} from "../../making/poster/look.ts";
import { marked, markInk } from "../../making/poster/parts.ts";
import { below, folderAt, HIGH, lineOf, plate, rule, WIDE, word } from "./near.ts";
import { rowsOf } from "./near-rows.ts";
import { addressOf, buttonsOf, TITLE, titleOf } from "./near-title.ts";
import { groundOf, ROW, shared, toolbarOf } from "./near-toolbar.ts";

/** How high a row of tabs and the head of the files are, and the row with the address that is under tabs in the title bar. */
const TABS = 21;
const HEAD = 33;
const ADDRESS = 26;

/** How wide the sidebar is, and how far things that lie on the window are apart. */
const RAIL = 62;
const GAP = 7;

/** Where the parts of the window are. */
interface Plan {
    /** The rows under a title bar that has the tabs in it. */
    readonly rows?: Room;
    readonly rail: Room;
    /** Where the row of tabs over the files begins. */
    readonly tabs: number;
    readonly sheet: Room;
    readonly files: Room;
    readonly bar: Room;
    /** How round each corner of the sheet is. */
    readonly corners: Corners;
    /** Whether the sheet goes on to the edge of the window, on the side away from the sidebar and at the foot. */
    readonly goesOn: boolean;
}

/** The title bar, the sidebar, and the sheet with a few files and the toolbar on it. */
export function windowNear(look: Look): string {
    const { seen } = look;
    const plan = planOf(look);
    const { rail, rows, sheet, files } = plan;
    return [
        box(0, 0, WIDE, HIGH, 0, painted(look, seen.window)),
        seen.title === seen.window ? "" : box(0, 0, WIDE, TITLE, 0, painted(look, seen.title)),
        sidebarOf(look, rail),
        rows ? rowsUnder(look, rows) : titleOf(look, sheet.x + (sheet.x < rail.x ? GAP : 0), 100, WIDE),
        sheetOf(look, plan),
        tabsOf(look, plan),
        headOf(look, files),
        rowsOf(look, below(files, HEAD)),
        toolbarOf(look, plan.bar, isBarInRows(look) ? undefined : plan.corners),
    ].join("");
}

/** What is over all of the window where the tabs are in the title bar: they, and a row with the address under them. */
function rowsUnder(look: Look, rows: Room): string {
    const { seen, style } = look;
    const [x, y] = [rows.x + 5, TITLE - TABS + 2];
    const address = (ground: string) => addressOf(look, ground, rows.x + 8, rows.y + 4, rows.wide - 16);
    if (!hasRows(look)) {
        const loose: Room = { x, y: y - 1, wide: 56, high: TABS - 3 };
        const other = tabOf(look, { ...loose, x: x + 60 }, seen.title, false);
        return tabOf(look, loose, seen.title, true) + other + address(seen.window) + buttonsOf(look, WIDE);
    }
    // The open tab is a part of the rows. They have the color of the toolbar where that is a strip of them.
    const isCard = isOnCards(look);
    const ground = isBarInRows(look) && style.barShape === "strip" ? groundOf(look) : seen.sheet;
    // From one side of the window to the other they have no line at their ends.
    const all = { ...rows, x: -9, wide: rows.wide + 18 };
    const edged = `${painted(look, ground)} ${lineOf(look)}`;
    const round = isCard ? roundOf(look, "Sheet", 10, 20) : 0;
    const open: Room = { x: x + round, y, wide: 56, high: TABS - 2 };
    return [
        isCard ? plate(look, rows, round, ground) : path(cornered(all, [0, 0, 0, 0]), edged),
        tabOf(look, { ...open, x: open.x + 60, high: TABS - 4 }, seen.title, false),
        folderTab(look, open, rows.y + 1.5, ground),
        address(ground),
        buttonsOf(look, WIDE),
    ].join("");
}

function planOf(look: Look): Plan {
    const { style } = look;
    const isIslands = style.sheet === "islands";
    const isApart = isOnCards(look);
    const far = isApart ? GAP : 0;
    const [edge, between] = isIslands ? [GAP, GAP] : [0, 4];
    const isFirst = style.sidebar !== "end";
    // The toolbar can be in the rows that are over all of the window.
    const isInRows = isBarInRows(look);
    const under = { x: far, y: TITLE, wide: WIDE - 2 * far, high: ADDRESS + (isInRows ? ROW : 0) };
    const rows = style.tabs === "title" ? under : undefined;
    const from = rows ? TITLE + rows.high + far : TITLE;
    const rail = { x: isFirst ? edge : WIDE - edge - RAIL, y: from, wide: RAIL, high: HIGH - from - far };
    const [x, end] = isFirst ? [rail.x + RAIL + between, WIDE - far] : [far, rail.x - between];
    // Cards lie on the window, and so does the toolbar, down to its foot. Tabs that are a part of a card are right over it.
    const foot = isIslands && style.bar !== "top" ? HIGH : HIGH - far;
    const beside = { x, y: from, wide: end - x, high: foot - from };
    const row = ["top", "folder"].includes(style.tabs) ? TABS : 0;
    const isBarFirst = isIslands && style.tabs === "folder" && style.bar === "top";
    const room = below(beside, isBarFirst ? 0 : row);
    const { bar, files: rest } = isInRows
        ? { bar: { ...under, y: TITLE + ADDRESS, high: ROW }, files: room }
        : shared(look, room);
    const files = below(rest, isBarFirst ? row : 0);
    const round = roundOf(look, "Sheet", 10, 20);
    const joined: Corners = hasRows(look) ? [0, 0, 0, 0] : isFirst ? [round, 0, 0, 0] : [0, round, 0, 0];
    return {
        rows,
        rail,
        tabs: isBarFirst ? rest.y : from,
        sheet: isIslands ? files : room,
        files,
        bar,
        corners: isApart ? [round, round, round, round] : joined,
        goesOn: !isApart,
    };
}

/** The places in the sidebar: the color of each, and how long its name is. */
const PLACES = [
    ["purple", 27],
    ["blue", 20],
    ["green", 29],
    ["orange", 18],
    ["pink", 25],
    ["teal", 22],
] as const;

/** The sidebar, on the window or on a part of its own, with the open tab where the tabs are in it. */
function sidebarOf(look: Look, room: Room): string {
    const { seen, style } = look;
    const isApart = style.sheet === "islands";
    const ground = isApart ? seen.sheet : seen.sidebar;
    const ink = inkOf(look, ground);
    const hasTab = style.tabs === "sidebar";
    const step = { compact: 13, regular: 15.5, roomy: 19 }[style.density as string]!;
    const first = room.y + (hasTab ? 39 : 14);
    const places = PLACES.slice(0, Math.floor((HIGH - first + 6) / step)).map(([key, wide], nth) => {
        const y = first + nth * step;
        return box(room.x + 11, y - 4.5, 9, 9, 3, filled(seen[key])) + word(room.x + 26, y, wide, ink, 0.45);
    });
    const paint = painted(look, ground);
    return [
        isApart ? plate(look, room, roundOf(look, "Sheet", 10, 20), ground) : "",
        isApart || ground === seen.window ? "" : box(room.x - 4, room.y, room.wide + 8, room.high, 0, paint),
        hasTab ? tabOf(look, { x: room.x + 5, y: room.y + 6, wide: room.wide - 10, high: 20 }, ground, true) : "",
        ...places,
    ].join("");
}

/** A tab. The one that is open is marked. */
function tabOf(look: Look, room: Room, ground: string, isOpen: boolean): string {
    const ink = isOpen && look.style.marks === "solid" ? markInk(look, ground) : inkOf(look, ground);
    const y = room.y + room.high / 2;
    return [
        isOpen ? marked(look, room, ground, roundOf(look, "Tabs", 6)) : "",
        folderAt(look, room.x + 5, y - 6, 12),
        word(room.x + 21, y, 23, ink, isOpen ? 0.85 : 0.4),
    ].join("");
}

/** The tabs over the sheet, where they are there. As folders the open one is a part of the sheet. */
function tabsOf(look: Look, { sheet, tabs }: Plan): string {
    const { seen, style } = look;
    if (!["top", "folder"].includes(style.tabs)) return "";
    const isFolder = style.tabs === "folder";
    const [y, high] = [tabs + 1, TABS - 3];
    const open: Room = { x: sheet.x + 4, y, wide: 56, high };
    const other = tabOf(look, { ...open, x: open.x + 60 }, seen.window, false);
    if (!isFolder) return tabOf(look, open, seen.window, true) + other;
    return other + folderTab(look, open, sheet.y + 1.5, seen.sheet);
}

/** A tab that goes on down to `foot`, into what is filled with `ground` there. */
function folderTab(look: Look, open: Room, foot: number, ground: string): string {
    const { y, high } = open;
    const round = Math.min(10, roundOf(look, "Tabs", 8));
    const line = lineOf(look);
    const way = `M${n(open.x)} ${n(foot)}V${n(y + round)}q0 ${n(-round)} ${n(round)} ${n(-round)}h${n(open.wide - 2 * round)}q${n(round)} 0 ${n(round)} ${n(round)}V${n(foot)}`;
    return [
        path(way, `${painted(look, ground)} ${line}`),
        folderAt(look, open.x + 6, y + high / 2 - 5, 12),
        word(open.x + 22, y + high / 2 + 1, 23, inkOf(look, ground)),
    ].join("");
}

/** What the files are on: a part of the window, a card, or nothing. */
function sheetOf(look: Look, { sheet, corners, goesOn, rail }: Plan): string {
    const { seen, style } = look;
    if (style.sheet === "open") return "";
    if (!goesOn) return plate(look, sheet, corners[0], seen.sheet);
    const { x, y, wide, high } = sheet;
    const all = { x: x < rail.x ? x - 9 : x, y, wide: wide + 9, high: high + 9 };
    return path(cornered(all, corners), `${painted(look, seen.sheet)} ${lineOf(look)}`);
}

/** The folder that is open, over the files. */
function headOf(look: Look, { x, y, wide }: Room): string {
    const { seen, style } = look;
    return [
        folderAt(look, x + 10, y + 6, 23),
        box(x + 40, y + 8, 44, 8.5, 4.25, filled(inkOf(look, seen.sheet))),
        word(x + 40, y + 23, 62, seen.quiet, 0.6),
        style.sheet === "open" ? rule(look, x + 8, y + HEAD - 1, wide - 16) : "",
    ].join("");
}
