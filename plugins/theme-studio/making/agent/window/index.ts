// A window of Glint in a theme, as a picture that is true to what Glint shows: each part where the theme puts it, in
// the colors that it has there, with real words. An agent judges its work by it, so what it can't show it says.

import { clipped, cornered, n, type Room, roundOf } from "../../poster/look.ts";
import type { Seen, Theme } from "../../theme.ts";
import { type Named } from "../names.ts";
import { filmIn, weatherIn } from "./air.ts";
import { aloneIn } from "./alone.ts";
import { titleIn, toolbarIn } from "./bars.ts";
import { edgeIn, patternIn } from "./behind.ts";
import { listIn } from "./files.ts";
import { type Frame, frameOf, WINDOW } from "./frame.ts";
import { behindGlass } from "./glass.ts";
import { headIn } from "./head.ts";
import { iconsIn, SHEET } from "./icons.ts";
import { layoutOf, RAIL, sheetRound } from "./layout.ts";
import { railIn } from "./rail.ts";
import { severalIn } from "./several.ts";
import { fourOf } from "./shapes.ts";
import { backIn, sheetIn } from "./sheet.ts";
import { stuckIn } from "./stickers.ts";
import { tilesIn } from "./tiles.ts";
import { movedIn, type Tone } from "./tones.ts";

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

/** What is `drawn` within a room, so many times as large. */
function pictured({ look, hinted }: Frame, drawn: string, room: Room, times: number): Shown {
    const [wide, high] = [Math.round(room.wide * times), Math.round(room.high * times)];
    const at = [room.x, room.y, room.wide, room.high].map(n).join(" ");
    const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" width="${wide}" height="${high}" viewBox="${at}">` +
        `<defs>${[...look.defs.values()].join("")}</defs>${drawn}</svg>`;
    return { svg, wide, high, hinted: [...hinted] };
}

/** All of a window, and where its head is. */
function windowIn(frame: Frame, isTiled: boolean): { drawn: string; head: Room } {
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
    const head = headIn(frame, files);
    const below = { ...files, y: head.foot, high: files.y + files.high - head.foot };
    const round = Math.min(8, roundOf(look, "Sheet", 8));
    const parts = [
        railIn(frame, layout.rail, onIsland),
        titleIn(frame),
        sheetIn(frame, layout, air(tones.files)),
        clipped(look, "head", cornered(sheet, corners), head.drawn),
        (isTiled ? tilesIn : listIn)(frame, below),
        head.out,
        toolbarIn(frame, layout, isTiled),
        stuckIn(frame, "top", all, tones.files),
        filmIn(frame),
    ];
    const behind = behindGlass(frame, backIn(frame) + stuckIn(frame, "window", all, tones.window));
    const inside = clipped(look, "all", cornered(all, fourOf(round)), behind + parts.join(""));
    return { drawn: inside + edgeIn(frame, round), head: head.room };
}
