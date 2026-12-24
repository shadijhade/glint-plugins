// A window of Glint in the look of a theme, drawn simply: what has the theme's colors and shapes is there, and small
// words are bars.

import { colorsOf, mixed } from "../color.ts";
import { filesOf } from "./files.ts";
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
    inkOf,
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
    const { rail, tabs, sheet } = roomsOf(look, all);
    const corners = cornersOf(look, rail.x === 0);
    const outline = (at: number) =>
        cornered({ x: at, y: at, wide: wide + BEYOND, high: high + BEYOND }, [windowRound(look), 0, 0, 0]);
    const edge = edgeOf(look);
    return [
        path(outline(0), painted(look, seen.window, isClear ? 0.72 : 1)),
        stickersOn(look, "window", all, seen.window),
        sidebarOf(look, rail, Math.min(free, high - GAP)),
        titleOf(look, wide, rail.x === 0),
        sheetOf(look, sheet, corners, isClear),
        tabs ? tabsOf(look, tabs) : "",
        filesOf(look, sheet, corners),
        stickersOn(look, "top", all, seen.window),
        style.film === "scan" ? path(outline(0), scanned(look)) : "",
        edge && path(outline(0.5), `fill="none" ${edge}`),
    ].join("");
}

/** Where the parts of the window are. Tabs in the sidebar have no row of their own. */
function roomsOf({ style }: Look, { wide, high }: Room): { rail: Room; sheet: Room; tabs?: Room } {
    const isEnd = style.sidebar === "end";
    const far = ["islands", "card"].includes(style.sheet) ? GAP : 0;
    const row = style.tabs === "sidebar" ? 0 : 33;
    const [x, across] = [isEnd ? far : RAIL, wide - RAIL - far];
    return {
        rail: { x: isEnd ? wide - RAIL : 0, y: TITLE, wide: RAIL, high: high - TITLE },
        tabs: row > 0 ? { x, y: TITLE, wide: across, high: row } : undefined,
        sheet: { x, y: TITLE + row, wide: across, high: high - TITLE - row - far },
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

/** The title bar: the theme's mark, the signs to go back and forth, the path and the window's buttons. */
function titleOf(look: Look, wide: number, isAfterRail: boolean): string {
    const { seen } = look;
    const [ink, y] = [inkOf(look, seen.title), TITLE / 2];
    const from = isAfterRail ? RAIL + 4 : 44;
    const room = { x: 0, y: 0, wide: wide + BEYOND, high: TITLE };
    const steps: readonly (readonly [Sign, number])[] = [
        ["back", 1],
        ["forth", 0.4],
        ["up", 1],
        ["again", 1],
    ];
    return [
        seen.title === seen.window ? "" : path(cornered(room, [windowRound(look), 0, 0, 0]), painted(look, seen.title)),
        emblem(look, 15, y - 11, 22),
        ...steps.map(([name, much], at) => sign(name, from + 14 + at * 29, y, 16, ink, much)),
        addressOf(look, from + 126, wide - 118, ink),
        buttonsOf(look, wide, y, ink),
    ].join("");
}

/** The path to the folder, from `start` to `end`: in a box, on a line, or with nothing round it. */
function addressOf(look: Look, start: number, end: number, ink: string): string {
    const y = TITLE / 2;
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
    if (look.style.sheet === "open") return [0, 0, 0, 0];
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
function tabsOf(look: Look, { x, y, high }: Room): string {
    const { seen, style } = look;
    const wide = 172;
    if (style.tabs !== "folder") {
        const middle = y + high / 2 - 2;
        const own = lookOfTabs(look);
        const mark = marked(own, { x: x + 8, y, wide, high: high - 4 }, seen.window, roundOf(look, "Tabs", 8, 14));
        const open = tabIn(look, x + 8, middle, wide, markInk(own, seen.window));
        return mark + open + tabBeside(look, x + wide + 16, middle, seen.window);
    }
    const from = x + sheetRound(look) + 6;
    const ground = headGround(look);
    const middle = y + high / 2 + 0.5;
    return (
        path(folderTab(from, y, wide, high + 1, roundOf(look, "Tabs", 8, 14)), painted(look, ground)) +
        tabIn(look, from, middle, wide, inkOf(look, ground)) +
        tabBeside(look, from + wide + 8, middle, seen.window)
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
