// A window of Glint in a theme, as a picture that is true to what Glint shows: each part where the theme puts it, in
// the colors that it has there, with real words. An agent judges its work by it, so what it can't show it says.

import { clipped, cornered, n, type Room, roundOf } from "../../poster/look.ts";
import type { Seen, Theme } from "../../theme.ts";
import { type Named } from "../names.ts";
import { filmIn, weatherIn } from "./air.ts";
import { aloneIn } from "./alone.ts";
import { toolbarIn } from "./bars.ts";
import { edgeIn, patternIn } from "./behind.ts";
import { listIn } from "./files.ts";
import { type Frame, frameOf, WINDOW } from "./frame.ts";
import { behindGlass } from "./glass.ts";
import { headIn } from "./head.ts";
import { iconsIn, SHEET } from "./icons.ts";
import { type Layout, layoutOf, partOf, RAIL, sheetRound, unsaid, type Written } from "./layout.ts";
import { railIn } from "./rail.ts";
import { severalIn } from "./several.ts";
import { fourOf } from "./shapes.ts";
import { backIn, sheetIn } from "./sheet.ts";
import { stuckIn } from "./stickers.ts";
import { tilesIn } from "./tiles.ts";
import { movedIn, type Tone } from "./tones.ts";
import { titleIn } from "./top.ts";

/**
 * What of a window is to be seen: all of it with a list or with tiles, its head, that where there is little room for it,
 * or its small pictures alone.
 */
export type View = "window" | "tiles" | "head" | "narrow" | "icons";

/** A picture, how large it is, and what is otherwise in Glint's own window, in words for who looks at it. */
export interface Shown {
    readonly svg: string;
    readonly wide: number;
    readonly high: number;
    readonly hinted: readonly string[];
}

/** Words where they stand, and whether they are among those that stand back: dates, sizes, headings. */
export interface Said extends Written {
    readonly isQuiet: boolean;
}

/** A window without its words, as a picture of its own size, with where each of them stands. */
export interface Unsaid {
    readonly svg: string;
    readonly wide: number;
    readonly high: number;
    readonly words: readonly Said[];
    /** Where the header is. */
    readonly head: Room;
}

const { wide: WIDE, high: HIGH } = WINDOW;
/** How wide the window is whose head has little room, as one with a preview or a second pane beside the files has it. */
const NARROW = RAIL + 480;
/** How many times as large as the window the pictures of it are, and those of its head. */
const [TIMES, CLOSER] = [1.2, 1.6];
/** How strong the window's pattern and its weather still are over the files, where as much is seen through as usual. */
const [PATTERN, WEATHER] = [0.55, 0.6];

/** `theme` as it is on one of its sides, whose colors Glint has `seen`. */
export function shownIn(theme: Theme, isDark: boolean, seen: Seen, view: View): Shown {
    const wide = view === "narrow" ? NARROW : WIDE;
    const frame = frameOf(theme, isDark, seen, wide, HIGH);
    if (view === "icons") return pictured(frame, iconsIn(frame), SHEET, TIMES);
    const { drawn, head } = windowIn(frame, view === "tiles");
    const all = { x: 0, y: 0, wide, high: HIGH };
    if (!["head", "narrow"].includes(view) || head.high === 0) return pictured(frame, drawn, all, TIMES);
    // The head with a little of what is round it.
    const room = { x: head.x - 12, y: head.y - 10, wide: head.wide + 12, high: head.high + 44 };
    return pictured(frame, drawn, room, CLOSER);
}

/** The same window without its words, all of it, or as small as one with a preview beside the files has its header. */
export function unsaidIn(theme: Theme, isDark: boolean, seen: Seen, isNarrow = false): Unsaid {
    const wide = isNarrow ? NARROW : WIDE;
    const frame = frameOf(theme, isDark, seen, wide, HIGH);
    const noted = unsaid(frame.look);
    // The film lies over the words as well, so it isn't among what is behind them.
    const { drawn, head, layout } = windowIn(frame, false, "");
    const { svg } = pictured(frame, drawn, { x: 0, y: 0, wide, high: HIGH }, 1);
    // Of a file at the foot of the list only a part may be there.
    const foot = layout.files.y + layout.files.high;
    const quiet = new Set(Object.values(frame.tones).map((tone) => tone?.quiet));
    const words = noted
        .filter(({ part, room }) => part !== "the files" || room.y + room.high <= foot)
        .map((one) => ({ ...one, isQuiet: quiet.has(one.color) }));
    return { svg, wide, high: HIGH, words, head };
}

/** A few looks as small windows on one sheet, each with its number and its name. */
export function sheetOf(looks: readonly { theme: Theme; isDark: boolean; seen: Seen }[]): Shown {
    const all = looks.map(({ theme, isDark, seen }) => ({
        ...shownIn(theme, isDark, seen, "window"),
        name: theme.name,
    }));
    return { ...severalIn(all), hinted: all.flatMap(({ hinted }) => hinted) };
}

/** The drawing `name` of `theme` by itself on both of its sides, which is for what `named` says. */
export function drawingIn(theme: Theme, sides: { light: Seen; dark: Seen }, name: string, named: Named): Shown {
    const { drawn, room } = aloneIn(theme, sides, name, named);
    return pictured(frameOf(theme, false, sides.light, WIDE, HIGH), drawn, room, TIMES);
}

/** Which colors of a theme Glint shows as others than it names, and as which: "window as #a9b0ba". */
export const movedOn = (theme: Theme, isDark: boolean, seen: Seen): string[] =>
    movedIn(frameOf(theme, isDark, seen, WIDE, HIGH).look);

/** A window that is drawn, and where its head and its parts are. */
interface Drawn {
    readonly drawn: string;
    readonly head: Room;
    readonly layout: Layout;
}

/** What is `drawn` within a room, so many times as large. */
function pictured({ look, hinted }: Frame, drawn: string, room: Room, times: number): Shown {
    const [wide, high] = [Math.round(room.wide * times), Math.round(room.high * times)];
    const at = [room.x, room.y, room.wide, room.high].map(n).join(" ");
    const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" width="${wide}" height="${high}" viewBox="${at}">` +
        `<defs>${[...look.defs.values()].join("")}</defs>${drawn}</svg>`;
    return { svg, wide, high, hinted: [...hinted] };
}

/** All of a window under its film, and where its parts and its head are. */
function windowIn(frame: Frame, isTiled: boolean, film = filmIn(frame)): Drawn {
    const { look, tones, wide, high } = frame;
    const all = { x: 0, y: 0, wide, high };
    const layout = layoutOf(frame);
    const { sheet, corners, files } = layout;
    // The more is seen through a sheet, the more there is on it of the window's pattern and weather.
    const air = (tone: Tone) => {
        const share = (usual: number) => Math.min(1, (usual * look.style.seeThrough) / 50);
        return patternIn(frame, tone, share(PATTERN)) + weatherIn(frame, tone, share(WEATHER));
    };
    const onIsland = (tone: Tone, room: Room) =>
        clipped(look, "island", cornered(room, fourOf(sheetRound(look))), air({ ...tone, id: "island" }));
    const head = { drawn: "", out: "", foot: files.y, room: files };
    partOf(frame, "the header", () => Object.assign(head, headIn(frame, files)).drawn);
    const below = { ...files, y: head.foot, high: files.y + files.high - head.foot };
    const round = Math.min(8, roundOf(look, "Sheet", 8));
    const parts = [
        partOf(frame, "the sidebar", () => railIn(frame, layout.rail, onIsland)),
        partOf(frame, "the title bar", () => titleIn(frame, layout)),
        partOf(frame, "the tabs", () => sheetIn(frame, layout, air(tones.files))),
        clipped(look, "head", cornered(sheet, corners), head.drawn),
        partOf(frame, "the files", () => (isTiled ? tilesIn : listIn)(frame, below)),
        head.out,
        partOf(frame, "the toolbar", () => toolbarIn(frame, layout, isTiled)),
        stuckIn(frame, "top", all, tones.files),
        film,
    ];
    const behind = behindGlass(frame, backIn(frame) + stuckIn(frame, "window", all, tones.window));
    const inside = clipped(look, "all", cornered(all, fourOf(round)), behind + parts.join(""));
    return { drawn: inside + edgeIn(frame, round), head: head.room, layout };
}
