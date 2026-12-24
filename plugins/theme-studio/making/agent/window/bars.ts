// The title bar of a window, its toolbar, and the words at its foot.

import { box, card, cornered, disc, filled, lined, n, painted, path, type Room, roundOf } from "../../poster/look.ts";
import { mixed } from "../../color.ts";
import type { Frame } from "./frame.ts";
import { glassIn, isGlass, ON_GLASS } from "./glass.ts";
import { toldOn } from "./hues.ts";
import { behindHead, type Layout, pillOf, RAIL, sheetRound, TITLE, weightsOf, wideIn, writeAt } from "./layout.ts";
import { FLOATS, fillWith, fourOf, lineAt, lineRound } from "./shapes.ts";
import { signAt } from "./pictures.ts";
import { motifAt, motifOf, wideOfMotif } from "./stickers.ts";
import type { Tone } from "./tones.ts";

/** How large the window's sign is. */
const SIGN = 20;

/** The title bar: the theme's mark, the ways back and forth, the path, and the buttons of the window. */
export function titleIn(frame: Frame): string {
    const { look, tones, wide } = frame;
    const { title, window, rail } = tones;
    const isLeft = look.style.sidebar !== "end";
    const isApart = title !== window;
    // What is over the sidebar's own color goes with that, while the title bar has none.
    const over = (isOnRail: boolean) => (isOnRail && !isApart && look.style.sheet !== "islands" ? rail : title);
    const start = isLeft ? RAIL + 15 : 143;
    const middle = TITLE / 2;
    const ways = ["arrow-left", "arrow-right", "arrow-up", "rotate-cw"].map((name, at) =>
        signAt(frame, name, start + at * 32, middle, title.text, 16, at === 1 ? 0.4 : 1),
    );
    return [
        isApart ? box(0, 0, wide, TITLE, 0, painted(look, title.fill)) : "",
        markIn(frame, over(isLeft)),
        ...ways,
        buttonsIn(frame, over(!isLeft)),
        addressIn(frame, start + 118, wide - 109),
    ].join("");
}

/** What stands for the window at its corner: Glint's folder, or what the theme has in its place. */
function markIn(frame: Frame, tone: Tone): string {
    const motif = motifOf(frame.look.style.emblem);
    const [x, y] = [18, TITLE / 2];
    if (!motif) return LOGO(x, y - SIGN / 2);
    const wide = Math.max(SIGN, wideOfMotif(frame, motif, SIGN));
    return motifAt(frame, tone, motif, { x: x + wide / 2, y, high: SIGN, color: tone.accent });
}

/** Glint's own mark: a folder with a glint on its corner. */
const LOGO = (x: number, y: number): string =>
    `<g transform="translate(${n(x)} ${n(y)}) scale(.0195)">` +
    `<path d="M176 168H366C398 168 420 180 440 202L486 252H848Q928 252 928 332V776H96V248Q96 168 176 168Z" ` +
    `fill="#e88f14"/><rect x="96" y="344" width="832" height="512" rx="80" fill="#ffc53e"/>` +
    `<path d="M764 76C790 215 839 264 976 290C839 316 790 365 764 504C738 365 689 316 552 290C689 264 738 215 764 ` +
    `76Z" fill="#ec4899"/></g>`;

/** The path to the folder and what searches in it: in a box, on a line, or with nothing round them. */
function addressIn(frame: Frame, from: number, to: number): string {
    const { look, tones } = frame;
    const { title } = tones;
    const { address } = look.style;
    const middle = TITLE / 2;
    const round = address === "pill" ? pillOf(look, "Controls") : roundOf(look, "Controls", 8);
    const isBox = address === "box" || address === "pill";
    const [, medium] = weightsOf(look);
    let x = from + 19;
    const step = (text: string, color: string, weight?: number) => {
        const more = signAt(frame, "chevron-right", x + 24, middle, title.quiet, 12, 0.8);
        x += 38;
        const said = writeAt(look, text, x, middle, { color, weight });
        x += wideIn(look, text, 14, weight) - 6;
        return more + said;
    };
    const steps = [
        signAt(frame, "monitor", x, middle, title.quiet),
        step("Drive (D:)", title.quiet),
        step("Studio", title.text, medium),
        signAt(frame, "chevron-right", x + 24, middle, title.quiet, 12, 0.8),
    ];
    const search = Math.max(x + 40, from + (to - from) * 0.66);
    const room = { x: from, y: 7, wide: to - from, high: 34 };
    const field = () =>
        isGlass(look, "field")
            ? glassIn(frame, "field", room, fourOf(Math.min(round, 17)), title.glass[0], title === tones.window)
            : box(from, 7, to - from, 34, round, fillWith(title.glass)) + lineRound(room, round, title.line);
    return [
        isBox ? field() : "",
        address === "line" ? box(from, 40, to - from, 1, 0, fillWith(title.field)) : "",
        ...steps,
        lineAt(search, 15, 1, 18, title.line),
        signAt(frame, "search", search + 18, middle, title.quiet),
        writeAt(look, "Search Studio", search + 32, middle, { color: title.quiet, room: to - search - 40 }),
    ].join("");
}

/** The buttons of the window: signs, or three dots. */
function buttonsIn(frame: Frame, tone: Tone): string {
    const middle = TITLE / 2;
    const [low, large, close] = [84.8, 51.2, 17.6].map((off) => frame.wide - off);
    if (frame.look.style.buttons === "dots") {
        const colors = ["#febc2e", "#28c840", "#ff5f57"].map((color) => toldOn(frame, tone, color));
        return [low, large, close].map((x, at) => disc(x, middle, 6.5, filled(colors[at]))).join("");
    }
    const way =
        `M${n(low - 5)} ${middle}h10M${n(large - 4.5)} ${middle - 4.5}h9v9h-9z` +
        `M${n(close - 5)} ${middle - 5}l10 10m0-10l-10 10`;
    return path(way, lined(tone.text, 1.1));
}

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
    const hasBar = tones.bar.id === "bar" && tones.bar.fill !== tones.files.fill;
    const isFlat = style.barShape === "flat";
    const tone = hasBar ? tones.bar : isFlat ? around : tones.files;
    const fill = hasBar ? tone.fill : tone.panel;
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
    const own = hasBar ? tone.round : tone.panel;
    const glass = (room: Room, round: number) =>
        isGlass(look, "bar") && glassIn(frame, "bar", room, fourOf(round), own, isApart || style.sheet === "open");
    let ground = "";
    if (style.barShape === "strip" && isApart) {
        const round = sheetRound(look);
        ground = glass(bar, round) || card(look, bar, round, painted(look, fill), FLOATS);
    } else if (style.barShape === "strip") {
        const isTop = style.bar === "top";
        const [a, b, c, d] = corners;
        const much = isGlass(look, "sheet") ? ON_GLASS : 1;
        ground =
            path(cornered(bar, isTop ? [a, b, 0, 0] : [0, 0, c, d]), painted(look, fill, much)) +
            lineAt(bar.x, isTop ? bar.y + bar.high - 1 : bar.y, sheet.wide, 1, tone.line);
    } else if (!isFlat) {
        ground =
            glass(island, round) ||
            card(look, island, round, painted(look, fill), FLOATS) + lineRound(island, round, tone.line);
    } else if (hasBar) ground = box(island.x, island.y, wide, 40, round, painted(look, fill));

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
    const start = isBeside && style.barAlign === "start" ? left + wide : bar.x;
    const end = isBeside && style.barAlign === "end" ? left : bar.x + bar.wide;
    const taken = isBeside && style.barAlign === "center" ? wide : 0;
    const on = isBeside && style.barShape === "strip" ? tone : around;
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
