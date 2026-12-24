// Glint's window from close by, with little on it: where its parts are, what is round, what has lines, and what lies on
// what.

import {
    box,
    type Corners,
    cornered,
    filled,
    inkOf,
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
import { TITLE, titleOf } from "./near-title.ts";
import { shared, toolbarOf } from "./near-toolbar.ts";

/** How high a row of tabs and the head of the files are. */
const TABS = 21;
const HEAD = 33;

/** How wide the sidebar is, and how far things that lie on the window are apart. */
const RAIL = 62;
const GAP = 7;

/** Where the parts of the window are. */
interface Plan {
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
    const { rail, sheet, files } = plan;
    return [
        box(0, 0, WIDE, HIGH, 0, painted(look, seen.window)),
        seen.title === seen.window ? "" : box(0, 0, WIDE, TITLE, 0, painted(look, seen.title)),
        sidebarOf(look, rail),
        titleOf(look, sheet.x + (sheet.x < rail.x ? GAP : 0), 100, WIDE),
        sheetOf(look, plan),
        tabsOf(look, plan),
        headOf(look, files),
        rowsOf(look, below(files, HEAD)),
        toolbarOf(look, plan.bar, plan.corners),
    ].join("");
}

function planOf(look: Look): Plan {
    const { style } = look;
    const isIslands = style.sheet === "islands";
    const isApart = isIslands || style.sheet === "card";
    const far = isApart ? GAP : 0;
    const [edge, between] = isIslands ? [GAP, GAP] : [0, 4];
    const isFirst = style.sidebar !== "end";
    const rail = { x: isFirst ? edge : WIDE - edge - RAIL, y: TITLE, wide: RAIL, high: HIGH - TITLE - far };
    const [x, end] = isFirst ? [rail.x + RAIL + between, WIDE - far] : [far, rail.x - between];
    // Cards lie on the window, and so does the toolbar, down to its foot. Tabs that are a part of a card are right over it.
    const foot = isIslands && style.bar !== "top" ? HIGH : HIGH - far;
    const beside = { x, y: TITLE, wide: end - x, high: foot - TITLE };
    const row = style.tabs === "sidebar" ? 0 : TABS;
    const isBarFirst = isIslands && style.tabs === "folder" && style.bar === "top";
    const room = below(beside, isBarFirst ? 0 : row);
    const { bar, files: rest } = shared(look, room);
    const files = below(rest, isBarFirst ? row : 0);
    const round = roundOf(look, "Sheet", 10, 20);
    const joined: Corners = isFirst ? [round, 0, 0, 0] : [0, round, 0, 0];
    return {
        rail,
        tabs: isBarFirst ? rest.y : TITLE,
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
    if (style.tabs === "sidebar") return "";
    const isFolder = style.tabs === "folder";
    const [y, high] = [tabs + 1, TABS - 3];
    const open: Room = { x: sheet.x + 4, y, wide: 56, high };
    const other = tabOf(look, { ...open, x: open.x + 60 }, seen.window, false);
    if (!isFolder) return tabOf(look, open, seen.window, true) + other;
    const round = Math.min(10, roundOf(look, "Tabs", 8));
    const [foot, line] = [sheet.y + 1.5, lineOf(look)];
    const way = `M${n(open.x)} ${n(foot)}V${n(y + round)}q0 ${n(-round)} ${n(round)} ${n(-round)}h${n(open.wide - 2 * round)}q${n(round)} 0 ${n(round)} ${n(round)}V${n(foot)}`;
    const ink = inkOf(look, seen.sheet);
    return [
        other,
        path(way, `${painted(look, seen.sheet)} ${line}`),
        folderAt(look, open.x + 6, y + high / 2 - 5, 12) + word(open.x + 22, y + high / 2 + 1, 23, ink),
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
