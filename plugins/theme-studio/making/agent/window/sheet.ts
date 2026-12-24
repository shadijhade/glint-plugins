// What the files of a window are on: the sheet with its shadow and its line, what is stuck on it, and the tabs over it.

import { drawingFor } from "../../poster/drawings.ts";
import {
    box,
    clipped,
    cornered,
    type Corners,
    filled,
    hasRows,
    isOnCards,
    lookOfTabs,
    n,
    path,
    type Room,
    roundOf,
} from "../../poster/look.ts";
import { weatherIn } from "./air.ts";
import { headFill } from "./bars.ts";
import { groundIn, patternIn, sceneIn } from "./behind.ts";
import type { Frame } from "./frame.ts";
import { glassIn, isGlass } from "./glass.ts";
import { behindHead, type Layout, rowOf, sheetRound, weightsOf, writeAt } from "./layout.ts";
import { lightIn } from "./light.ts";
import { folderAt, placeAt, signAt } from "./pictures.ts";
import { fillWith, fourOf, lain, markedAt, sheetWay } from "./shapes.ts";
import { stuckIn } from "./stickers.ts";
import { type Paint, seenIn, type Tone, toward } from "./tones.ts";

/** How wide a tab is. */
export const TAB = 200;

/** All that is behind the parts of a window. The scene isn't, where the head has it. */
export function backIn(frame: Frame): string {
    const { look, tones, wide, high } = frame;
    const isInHead = behindHead(look) === "scene" && !drawingFor(look, "head");
    return [
        groundIn(frame),
        lightIn(frame),
        isInHead ? "" : sceneIn(frame, tones.window, { x: 0, y: 0, wide, high }, 1),
        patternIn(frame, tones.window, 1),
        weatherIn(frame, tones.window, 1),
    ].join("");
}

/**
 * What lies on the window as a card that one sees through: its shadow, the window once more over that, as no shadow is
 * seen through a card, and what it is filled with.
 */
export function cardIn(
    frame: Frame,
    id: string,
    room: Room,
    corners: Corners,
    [color, much]: Paint,
    way = cornered(room, corners),
): string {
    const { look, tones } = frame;
    const { depth } = look.style;
    if (depth === "none") return path(way, fillWith([color, much]));
    const shadow = lain(look, room, corners[0], filled(tones.window.round));
    // A hard shadow would be seen as a thing of its own, so there a card lets nothing through.
    if (depth === "hard") return shadow + path(way, filled(toward(tones.window.round, color, much)));
    const ground = clipped(look, `${id}-ground`, cornered(room, corners), backIn(frame));
    return shadow + ground + path(way, fillWith([color, much]));
}

/** The sheet, with what is seen through it of the pattern and the weather, which is its `air`. */
export function sheetIn(frame: Frame, { sheet, corners, tabs }: Layout, air: string): string {
    const { look, tones } = frame;
    const { style } = look;
    const tone = tones.files;
    const round = sheetRound(look);
    const from = Math.max(tabs.x + (round > 0 ? round + 4 : 0), sheet.x + corners[0]);
    const isPart = style.tabs === "folder";
    const isOver = isPart || style.tabs === "top";
    const joins = isPart ? atHead(frame) : undefined;
    const row = isOver ? tabsIn(frame, { x: isPart ? from : tabs.x + 6, y: tabs.y, on: tones.window, joins }) : "";
    const stuck = stuckIn(frame, "files", sheet, tone);
    if (style.sheet === "open") return stuck + row;

    const isCard = isOnCards(look);
    const top = { x: from, right: from + TAB, y: tabs.y, round: tabRound(frame) };
    // One that is a part of the window goes on past the window's edges, where it has no line.
    const more = isCard ? 0 : 4;
    const room = { x: sheet.x || -more, y: sheet.y, wide: sheet.wide + more, high: sheet.high + more };
    const way = sheetWay(room, corners, isPart ? top : undefined);
    // Rows over it have a line at their foot.
    const edge =
        hasRows(look) && !isCard ? `M${n(sheet.x > 0 ? sheet.x : sheet.wide)} ${n(sheet.y)}v${n(sheet.high)}` : way;
    const [ink, plain] = tone.line;
    // What is behind the window is seen through glass, so it isn't drawn on it again. It has an edge of its own too.
    if (isGlass(look, "sheet")) return glassIn(frame, "sheet", room, corners, seenIn(tone, tone.sheet)) + stuck + row;
    return [
        isCard ? cardIn(frame, "sheet", sheet, corners, tone.sheet, way) : path(way, fillWith(tone.sheet)),
        clipped(look, "sheet", cornered(sheet, corners), air),
        stuck,
        plain > 0 ? path(edge, `fill="none" stroke="${ink}" stroke-opacity="${n(plain)}"`) : "",
        row,
    ].join("");
}

/** What a tab goes on into that is a part of the sheet: the colors at the head of that, and what it is filled with there. */
function atHead(frame: Frame): Joined {
    const { files, head } = frame.tones;
    const fill = headFill(frame);
    return { tone: head !== undefined && fill === head.round ? head : files, fill };
}

export const tabRound = ({ look }: Frame): number => Math.min(roundOf(look, "Tabs", 8), rowOf(look, 30) / 2);

/** What the open tab is a part of: its colors, and what it is filled with if that isn't what the way round it is. */
interface Joined {
    readonly tone: Tone;
    readonly fill?: string;
}

/** A row of tabs: where it begins, what it is on, and what the open one is a part of, if it is of something. */
interface Row {
    readonly x: number;
    readonly y: number;
    readonly on: Tone;
    readonly joins?: Joined;
}

/** The tabs in a row over the files, or in the title bar. */
export function tabsIn(frame: Frame, { x, y, on, joins }: Row): string {
    const { look, tones } = frame;
    const own = lookOfTabs(look);
    const { marks } = own.style;
    const { mark, files } = tones;
    const tall = rowOf(look, 30);
    const inside = joins?.tone ?? (marks === "solid" ? mark : on);
    const room: Room = { x: x + 1, y, wide: TAB - 2, high: tall };
    const round = roundOf(look, "Tabs", 6);
    const { fill = files.ground } = joins ?? {};
    const open = !joins
        ? marks === "fill" && isGlass(look, "field")
            ? glassIn(frame, "field", room, fourOf(round), seenIn(on, on.glass), on === tones.window)
            : markedAt(own, room, on, mark, on.open, round, true)
        : fill === files.ground
          ? ""
          : box(x + 0.5, y + 0.5, TAB - 1, tall + 2, tabRound(frame), filled(fill));
    const [middle, next, [, medium]] = [y + tall / 2, x + TAB, weightsOf(look)];
    return [
        open,
        folderAt(frame, inside, x + 11, middle - 9, 18),
        writeAt(look, "Studio", x + 35, middle, { color: inside.text, weight: medium }),
        signAt(frame, "x", next - 16, middle, inside.quiet, 12),
        placeAt(frame, on, next + 11, middle - 9, 18, "downloads"),
        writeAt(look, "Downloads", next + 35, middle, { color: on.quiet }),
        signAt(frame, "plus", next + TAB + 14, middle, on.quiet, 14),
    ].join("");
}
