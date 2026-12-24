// The toolbar of a window, and the words at its foot.

import { box, card, cornered, filled, isBarInRows, painted, path, type Room, roundOf } from "../../poster/look.ts";
import { mixed } from "../../color.ts";
import type { Frame } from "./frame.ts";
import { glassIn, isGlass, ON_GLASS } from "./glass.ts";
import { behindHead, type Layout, sheetRound, wideIn, writeAt } from "./layout.ts";
import { FLOATS, fourOf, lineAt, lineRound } from "./shapes.ts";
import { signAt } from "./pictures.ts";
import { hasBar, type Tone } from "./tones.ts";

// --------------------------------------------------------------------------------------------------------- Toolbar

/** A button: the part of the toolbar that a theme can leave it out with, its signs, its word, and its group. */
interface Button {
    readonly part: string;
    readonly signs: readonly string[];
    readonly word?: string;
    /** Whether it opens more. */
    readonly opens?: boolean;
    readonly group: number;
    /** It stays only while there is so much room. */
    readonly least?: number;
}
const BUTTONS: readonly Button[] = [
    { part: "new", signs: ["folder-plus"], word: "New folder", opens: true, group: 0 },
    { part: "edits", signs: ["scissors"], group: 1 },
    { part: "edits", signs: ["copy"], group: 1 },
    { part: "paste", signs: ["clipboard-paste"], group: 1 },
    { part: "edits", signs: ["pen-line"], group: 1 },
    { part: "edits", signs: ["trash"], group: 1 },
    { part: "tools", signs: ["wrench"], word: "Tools", opens: true, group: 2 },
    { part: "views", signs: ["list", "layout-grid", "columns-3"], group: 3, least: 620 },
    { part: "menu", signs: ["sliders-horizontal"], word: "View", opens: true, group: 4 },
];

/** The toolbar at its edge of the sheet, and the words at the foot of the window. */
export function toolbarIn(frame: Frame, { bar, sheet, corners, words }: Layout, isTiled: boolean): string {
    const { look, tones } = frame;
    const { style } = look;
    const isApart = style.sheet === "islands";
    const around = isApart ? tones.window : tones.files;
    const isOwn = hasBar(tones);
    const isFlat = style.barShape === "flat";
    // In the rows under a title bar it is on what they are on.
    const isInRows = isBarInRows(look);
    const isStrip = style.barShape === "strip";
    const tone = isOwn ? tones.bar : isFlat && !isInRows ? around : tones.files;
    const fill = isOwn ? tone.fill : tone.panel;
    const isWorded = style.barWords !== "icons";
    const hidden: readonly string[] = [style.barHides ?? []].flat();
    const wideOne = ({ signs, word, opens }: Button) =>
        signs.length > 1
            ? signs.length * 24 + 6
            : word && isWorded
              ? 44 + wideIn(look, word, 14) + (opens ? 22 : 0)
              : opens
                ? 52
                : 32;
    const shown = BUTTONS.filter(({ part, least = 0 }) => !hidden.includes(part) && bar.wide >= least);
    const between = (nth: number) => (nth === 0 ? 0 : shown[nth].group === shown[nth - 1].group ? 2 : 11);
    const wide = 14 + shown.reduce((sum, one, nth) => sum + between(nth) + wideOne(one), 0);
    const left =
        style.barAlign === "start"
            ? bar.x + 8
            : style.barAlign === "end"
              ? bar.x + bar.wide - 8 - wide
              : bar.x + (bar.wide - wide) / 2;
    const middle = bar.y + bar.high / 2;
    const island = { x: left, y: middle - 20, wide, high: 40 };
    const round = Math.min(roundOf(look, "Bar", 10), 20);
    const own = isOwn ? tone.round : tone.panel;
    const glass = (room: Room, round: number) =>
        isGlass(look, "bar") && glassIn(frame, "bar", room, fourOf(round), own, isApart || style.sheet === "open");
    let ground = "";
    if (isStrip && isApart && !isInRows) {
        const round = sheetRound(look);
        ground = glass(bar, round) || card(look, bar, round, painted(look, fill), FLOATS);
    } else if (isStrip && !isInRows) {
        const isTop = style.bar === "top";
        const [a, b, c, d] = corners;
        const much = isGlass(look, "sheet") ? ON_GLASS : 1;
        ground =
            path(cornered(bar, isTop ? [a, b, 0, 0] : [0, 0, c, d]), painted(look, fill, much)) +
            lineAt(bar.x, isTop ? bar.y + bar.high - 1 : bar.y, sheet.wide, 1, tone.line);
    } else if (!isFlat && !isStrip) {
        ground =
            glass(island, round) ||
            card(look, island, round, painted(look, fill), FLOATS) + lineRound(island, round, tone.line);
    } else if (isFlat && isOwn) ground = box(island.x, island.y, wide, 40, round, painted(look, fill));

    let x = left + 7;
    const buttons = shown.map((one, nth) => {
        const off = between(nth);
        x += off;
        const apart = off > 2 ? lineAt(x - 6, middle - 10, 1, 20, tone.border) : "";
        const drawn = buttonIn(frame, tone, one, { x, y: middle, wide: wideOne(one) }, isWorded, isTiled ? 1 : 0);
        x += wideOne(one);
        return apart + drawn;
    });
    const isBeside = style.bar !== "top";
    const start = isBeside && style.barAlign === "start" ? left + wide : sheet.x;
    const end = isBeside && style.barAlign === "end" ? left : sheet.x + sheet.wide;
    const taken = isBeside && style.barAlign === "center" ? wide : 0;
    const on = isBeside && isStrip ? tone : around;
    return ground + buttons.join("") + wordsIn(frame, on, start, end, words, taken);
}

/** Where a button is: its start, its middle and how wide it is. */
interface Spot {
    readonly x: number;
    readonly y: number;
    readonly wide: number;
}

/** A button. Of the ways to show the files the one numbered `view` is on. */
function buttonIn(
    frame: Frame,
    tone: Tone,
    one: Button,
    { x, y, wide }: Spot,
    isWorded: boolean,
    view: number,
): string {
    const { look } = frame;
    const { part, signs, word, opens } = one;
    if (signs.length > 1) {
        const all = signs.map((name, nth) => {
            return signAt(frame, name, x + 15 + nth * 24, y, nth === view ? tone.accent : tone.quiet, 14);
        });
        return (
            box(x, y - 14, wide, 28, roundOf(look, "Bar", 6), filled(tone.text, 0.06)) +
            box(x + 2 + view * 24, y - 12, 26, 24, roundOf(look, "Bar", 5), filled(tone.accent, 0.16)) +
            all.join("")
        );
    }
    const isQuiet = part === "edits" || part === "paste";
    return (
        signAt(frame, signs[0], x + (word || opens ? 18 : 16), y, isQuiet ? tone.quiet : tone.text) +
        (word && isWorded ? writeAt(look, word, x + 34, y, { color: tone.text }) : "") +
        (opens ? signAt(frame, "chevron-down", x + wide - 14, y, tone.text, 12, 0.7) : "")
    );
}

/** What the foot of the window says: what is there at its start, and how fast it was there at its end. */
function wordsIn(frame: Frame, tone: Tone, start: number, end: number, y: number, taken: number): string {
    const { look } = frame;
    const side = (end - start - taken) / 2 - 24;
    if (side < 56) return "";
    const quiet = { size: 12, color: tone.quiet, room: side };
    const time = "shown in 96 ms";
    const isTimed = side >= 128;
    const said = side >= 240 ? "11 items \u00b7 1 selected item \u00b7 4.6 MB" : "11 items";
    return (
        writeAt(look, said, start + 16, y, quiet) +
        signAt(frame, "zap", end - 22 - (isTimed ? wideIn(look, time, 12) + 4 : 0), y, tone.quiet, 12) +
        (isTimed ? writeAt(look, time, end - 16, y, { ...quiet, at: "right" }) : "")
    );
}

/** What color a folder's tab goes on with at the head of the sheet. */
export function headFill({ look, tones }: Frame): string {
    const { style } = look;
    if (style.bar === "top" && style.barShape === "strip" && style.sheet !== "islands") return tones.bar.round;
    const cover = style.head === "hidden" ? "none" : behindHead(look);
    if ((cover === "block" || cover === "scene") && tones.head) return tones.head.round;
    return cover === "wash" ? mixed(tones.files.ground, tones.files.accent, 0.2) : tones.files.ground;
}
