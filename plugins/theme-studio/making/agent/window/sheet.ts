// What the files of a window are on: the sheet with its shadow and its line, what is stuck on it, and the tabs over it.

import { drawingFor } from "../../poster/drawings.ts";
import {
    box,
    clipped,
    cornered,
    type Corners,
    filled,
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
import { type Paint, toward } from "./tones.ts";

/** How wide a tab is. */
const TAB = 200;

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
    const row = tabsIn(frame, tabs.y, style.tabs === "folder" ? from : tabs.x + 6);
    const stuck = stuckIn(frame, "files", sheet, tone);
    if (style.sheet === "open") return stuck + row;

    const isCard = style.sheet === "card" || style.sheet === "islands";
    const top = { x: from, right: from + TAB, y: tabs.y, round: tabRound(frame) };
    // One that is a part of the window goes on past the window's edges, where it has no line.
    const more = isCard ? 0 : 4;
    const room = { x: sheet.x || -more, y: sheet.y, wide: sheet.wide + more, high: sheet.high + more };
    const way = sheetWay(room, corners, style.tabs === "folder" ? top : undefined);
    const [ink, plain] = tone.line;
    // What is behind the window is seen through glass, so it isn't drawn on it again. It has an edge of its own too.
    if (isGlass(look, "sheet")) return glassIn(frame, "sheet", room, corners, tone.sheet[0]) + stuck + row;
    return [
        isCard ? cardIn(frame, "sheet", sheet, corners, tone.sheet, way) : path(way, fillWith(tone.sheet)),
        clipped(look, "sheet", cornered(sheet, corners), air),
        stuck,
        plain > 0 ? path(way, `fill="none" stroke="${ink}" stroke-opacity="${n(plain)}"`) : "",
        row,
    ].join("");
}

const tabRound = ({ look }: Frame): number => Math.min(roundOf(look, "Tabs", 8), rowOf(look, 30) / 2);

/** The row of tabs over the files. One that is a part of the sheet goes on into what is at the head of that. */
function tabsIn(frame: Frame, y: number, from: number): string {
    const { look, tones } = frame;
    if (look.style.tabs === "sidebar") return "";
    const own = lookOfTabs(look);
    const { tabs, marks } = own.style;
    const { window, mark, files, head } = tones;
    const [isPart, tall, fill] = [tabs === "folder", rowOf(look, 30), headFill(frame)];
    const isInHead = head !== undefined && fill === head.round;
    const inside = isPart ? (isInHead ? head : files) : marks === "solid" ? mark : window;
    const room: Room = { x: from + 1, y, wide: TAB - 2, high: tall };
    const round = roundOf(look, "Tabs", 6);
    const open = !isPart
        ? marks === "fill" && isGlass(look, "field")
            ? glassIn(frame, "field", room, fourOf(round), window.glass[0])
            : markedAt(own, room, window, mark, window.open, round, true)
        : fill === files.ground
          ? ""
          : box(from + 0.5, y + 0.5, TAB - 1, tall + 2, tabRound(frame), filled(fill));
    const [middle, next, [, medium]] = [y + tall / 2, from + TAB, weightsOf(look)];
    return [
        open,
        folderAt(frame, inside, from + 11, middle - 9, 18),
        writeAt(look, "Studio", from + 35, middle, { color: inside.text, weight: medium }),
        signAt(frame, "x", next - 16, middle, inside.quiet, 12),
        placeAt(frame, window, next + 11, middle - 9, 18, "downloads"),
        writeAt(look, "Downloads", next + 35, middle, { color: window.quiet }),
        signAt(frame, "plus", next + TAB - 14, middle, window.quiet, 14),
    ].join("");
}
