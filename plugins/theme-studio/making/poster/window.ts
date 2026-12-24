// A window of Glint in the look of a theme, drawn simply: what has the theme's colors and shapes is there, and small
// words are bars.

import { colorsOf, mixed } from "../color.ts";
import { barFillOf, filesOf, toolbarOf } from "./files.ts";
import { toned } from "./folders.ts";
import { emblem } from "./icons.ts";
import {
    box,
    card,
    cornered,
    type Corners,
    disc,
    edgeOf,
    filled,
    hasRows,
    inkOf,
    isBarInRows,
    isOnCards,
    lined,
    type Look,
    lookOfTabs,
    n,
    painted,
    path,
    type Room,
    roundOf,
} from "./look.ts";
import { bar, GAP, marked, markInk, named, RAIL, tabBeside, tabIn, TITLE, windowRound } from "./parts.ts";
import { sidebarOf } from "./sidebar.ts";
import { type Sign, sign } from "./signs.ts";
import { stickersOn } from "./stickers.ts";

/** How much further the window goes than what is seen of it, at its end and at its foot. */
const BEYOND = 24;

/** How wide a tab is, how high their row, and how high those are under a title bar with the tabs in it. */
const [TAB, TABS] = [172, 33];
const [ADDRESS, TOOLS] = [46, 42];

/** How large a window is, how much of its sidebar nothing lies on, and whether what is behind it is seen through it. */
interface View {
    wide: number;
    high: number;
    free: number;
    isClear: boolean;
}

/** A window of which so much can be seen. */
export function windowOf(look: Look, { wide, high, free, isClear }: View): string {
    const { seen, style } = look;
    const all: Room = { x: 0, y: 0, wide, high };
    const { rail, tabs, sheet, rows } = roomsOf(look, all);
    const corners = cornersOf(look, rail.x === 0);
    const outline = (at: number) =>
        cornered({ x: at, y: at, wide: wide + BEYOND, high: high + BEYOND }, [windowRound(look), 0, 0, 0]);
    const edge = edgeOf(look);
    return [
        path(outline(0), painted(look, seen.window, isClear ? 0.72 : 1)),
        stickersOn(look, "window", all, seen.window),
        sidebarOf(look, rail, Math.min(free, high - GAP)),
        titleOf(look, wide, rail.x === 0),
        rows ? rowsOf(look, rows) : "",
        sheetOf(look, sheet, corners, isClear),
        tabs ? tabsOf(look, tabs) : "",
        filesOf(look, sheet, corners),
        stickersOn(look, "top", all, seen.window),
        style.film === "scan" ? path(outline(0), scanned(look)) : "",
        edge && path(outline(0.5), `fill="none" ${edge}`),
    ].join("");
}

/** Where the parts of the window are. */
interface Rooms {
    readonly rail: Room;
    readonly sheet: Room;
    /** The row of tabs over the files. Those in the sidebar and in the title bar have none of their own. */
    readonly tabs?: Room;
    /** The rows under a title bar that has the tabs in it. */
    readonly rows?: Room;
}

function roomsOf(look: Look, { wide, high }: Room): Rooms {
    const { style } = look;
    const isEnd = style.sidebar === "end";
    const far = isOnCards(look) ? GAP : 0;
    const under = ADDRESS + (isBarInRows(look) ? TOOLS : 0);
    const rows = style.tabs === "title" ? { x: far, y: TITLE, wide: wide - far * 2, high: under } : undefined;
    const from = rows ? TITLE + under + far : TITLE;
    const row = ["top", "folder"].includes(style.tabs) ? TABS : 0;
    const [x, across] = [isEnd ? far : RAIL, wide - RAIL - far];
    return {
        rail: { x: isEnd ? wide - RAIL : 0, y: from, wide: RAIL, high: high - from },
        sheet: { x, y: from + row, wide: across, high: high - from - row - far },
        tabs: row > 0 ? { x, y: from, wide: across, high: row } : undefined,
        rows,
    };
}

/** The lines of an old screen, to paint over all of the window. */
function scanned({ seen, isDark, defs }: Look): string {
    const dark = mixed(colorsOf(seen.window)[0], "#000000", 0.8);
    const lines = box(0, 0, 8, 1.2, 0, filled(dark, isDark ? 0.42 : 0.07));
    defs.set("scan", `<pattern id="scan" width="8" height="3" patternUnits="userSpaceOnUse">${lines}</pattern>`);
    return `fill="url(#scan)"`;
}

// ---------------------------------------------------------------------------------------------------- Title bar

/** The title bar: the theme's mark, the window's buttons, and the address between them where the tabs aren't there. */
function titleOf(look: Look, wide: number, isAfterRail: boolean): string {
    const { seen, style } = look;
    const [ink, y] = [inkOf(look, seen.title), TITLE / 2];
    const room = { x: 0, y: 0, wide: wide + BEYOND, high: TITLE };
    const from = isAfterRail ? RAIL + 4 : 44;
    return [
        seen.title === seen.window ? "" : path(cornered(room, [windowRound(look), 0, 0, 0]), painted(look, seen.title)),
        emblem(look, 15, y - 11, 22),
        style.tabs === "title" ? "" : waysOf(look, from, wide - 118, y, ink),
        buttonsOf(look, wide, y, ink),
    ].join("");
}

/** The rows under a title bar that has the tabs in it: the open tab goes on into them, unless the window is of glass. */
function rowsOf(look: Look, { x, y, wide, high }: Room): string {
    const { seen, style } = look;
    const isStrip = isBarInRows(look) && style.barShape === "strip";
    const fill = isStrip ? barFillOf(look) : seen.sheet;
    const isCard = isOnCards(look);
    const ways = (ground: string) => waysOf(look, x + 2, x + wide - 14, y + ADDRESS / 2, inkOf(look, ground));
    if (!hasRows(look)) return looseTabs(look, 46, (TITLE - TABS) / 2, seen.title) + ways(seen.window);
    // From one side of the window to the other they have no line at their ends.
    const room = isCard ? { x, y, wide, high } : { x: -2, y, wide: wide + BEYOND + 4, high };
    const round = isCard ? sheetRound(look) : 0;
    const paint = painted(look, fill);
    const tools = { x: x + 2, y: y + ADDRESS, wide: wide - 4, high: TOOLS };
    return [
        isCard ? card(look, room, round, paint) : path(cornered(room, [0, 0, 0, 0]), `${paint} ${edgeOf(look)}`),
        joinedTabs(look, 46, TITLE - TABS, fill, seen.title),
        ways(fill),
        isBarInRows(look) ? toolbarOf(look, tools, [0, 0, 0, 0]) : "",
    ].join("");
}

/** The signs to go back and forth from `start` on, and after them the address up to `end`, round the line `y`. */
function waysOf(look: Look, start: number, end: number, y: number, ink: string): string {
    const steps: readonly (readonly [Sign, number])[] = [
        ["back", 1],
        ["forth", 0.4],
        ["up", 1],
        ["again", 1],
    ];
    return (
        steps.map(([name, much], at) => sign(name, start + 14 + at * 29, y, 16, ink, much)).join("") +
        addressOf(look, start + 126, end, y, ink)
    );
}

/** The path to the folder, from `start` to `end`: in a box, on a line, or with nothing round it. */
function addressOf(look: Look, start: number, end: number, y: number, ink: string): string {
    const round = look.style.address === "pill" ? 16 : roundOf(look, "Controls", 8, 16);
    const boxed = () => box(start, y - 16, end - start, 32, round, `${filled(ink, 0.07)} ${edgeOf(look)}`);
    const shapes: Readonly<Record<string, () => string>> = {
        plain: () => "",
        line: () => path(`M${n(start)} ${y + 16}H${n(end)}`, lined(ink, 1, 0.45)),
    };
    return [
        (shapes[look.style.address] ?? boxed)(),
        sign("screen", start + 20, y, 16, ink, 0.8),
        sign("more", start + 42, y, 12, ink, 0.5),
        bar(start + 54, y, 44, ink, 0.36),
        sign("more", start + 111, y, 12, ink, 0.5),
        named(look, start + 123, y, ink),
        sign("find", end - 20, y, 16, ink, 0.65),
    ].join("");
}

/** The buttons of the window: signs, or three dots. */
function buttonsOf(look: Look, wide: number, y: number, ink: string): string {
    const signs: readonly Sign[] = ["least", "most", "close"];
    if (look.style.buttons !== "dots") {
        return signs.map((name, at) => sign(name, wide - 88 + at * 28, y, 15, ink, 0.9)).join("");
    }
    const colors = ["yellow", "green", "red"].map((key) => toned(look, key));
    return colors.map((color, at) => disc(wide - 82 + at * 24, y, 6.5, filled(color))).join("");
}

// ---------------------------------------------------------------------------------------------------- Sheet and tabs

/** How round the sheet is at each of its corners: at none where it is open, at one where it goes on under the edge. */
function cornersOf(look: Look, isAfterRail: boolean): Corners {
    const round = sheetRound(look);
    if (look.style.sheet === "open" || (hasRows(look) && !isOnCards(look))) return [0, 0, 0, 0];
    if (look.style.sheet === "joined") return isAfterRail ? [round, 0, 0, 0] : [0, round, 0, 0];
    return [round, round, round, round];
}

const sheetRound = (look: Look): number => roundOf(look, "Sheet", 10, 20);

/** What the files are on. */
function sheetOf(look: Look, room: Room, corners: Corners, isClear: boolean): string {
    const { seen, style } = look;
    // A hard shadow is a dark sheet of its own right behind this one, and none of that is to be seen through it.
    const paint = painted(look, seen.sheet, isClear && style.depth !== "hard" ? 0.93 : 1);
    if (style.sheet === "open") return "";
    if (style.sheet !== "joined") return card(look, room, sheetRound(look), paint);
    // Its end is the window's, or the sidebar's where that is there.
    const beyond = { ...room, wide: room.wide + (room.x === 0 ? 0 : BEYOND), high: room.high + BEYOND };
    return path(cornered(beyond, corners), `${paint} ${edgeOf(look)}`);
}

/** The row of tabs over the files. */
const tabsOf = (look: Look, { x, y }: Room): string =>
    look.style.tabs === "folder"
        ? joinedTabs(look, x + sheetRound(look) + 6, y, headGround(look), look.seen.window)
        : looseTabs(look, x + 8, y, look.seen.window);

/** Tabs from (x, y) on, on this ground. What marks the open one is as in the sidebar. */
function looseTabs(look: Look, x: number, y: number, ground: string): string {
    const middle = y + TABS / 2 - 2;
    const own = lookOfTabs(look);
    return (
        marked(own, { x, y, wide: TAB, high: TABS - 4 }, ground, roundOf(look, "Tabs", 8, 14)) +
        tabIn(look, x, middle, TAB, markInk(own, ground)) +
        tabBeside(look, x + TAB + 8, middle, ground)
    );
}

/** Tabs from (x, y) on of which the open one is a part of what is under it, which is filled with `fill`. The other is on `ground`. */
function joinedTabs(look: Look, x: number, y: number, fill: string, ground: string): string {
    const middle = y + TABS / 2 + 0.5;
    return (
        path(folderTab(x, y, TAB, TABS + 1, roundOf(look, "Tabs", 8, 14)), painted(look, fill)) +
        tabIn(look, x, middle, TAB, inkOf(look, fill)) +
        tabBeside(look, x + TAB + 8, middle, ground)
    );
}

/** The way round a tab that is a part of the sheet under it. */
function folderTab(x: number, y: number, wide: number, high: number, round: number): string {
    const [r, foot] = [n(round), n(y + high)];
    return (
        `M${n(x - round)} ${foot}q${r} 0 ${r} -${r}V${n(y + round)}q0 -${r} ${r} -${r}H${n(x + wide - round)}` +
        `q${r} 0 ${r} ${r}V${n(y + high - round)}q0 ${r} ${r} ${r}z`
    );
}

/** The ground at the top of the sheet, which goes on in a tab that is part of it. */
function headGround({ seen, style }: Look): string {
    if (style.bar === "top" && style.barShape === "strip") return colorsOf(seen.toolbar)[0];
    return ["block", "scene"].includes(style.headCover) ? colorsOf(seen.head)[0] : seen.sheet;
}
