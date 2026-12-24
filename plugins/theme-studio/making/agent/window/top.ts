// What is over the sidebar and the files: the title bar, and where that has the tabs in it, the rows under it that go from
// one side of the window to the other.

import {
    box,
    disc,
    filled,
    hasRows,
    isBarInRows,
    isOnCards,
    lined,
    n,
    painted,
    path,
    type Room,
    roundOf,
} from "../../poster/look.ts";
import type { Frame } from "./frame.ts";
import { glassIn, isGlass } from "./glass.ts";
import { toldOn } from "./hues.ts";
import {
    ADDRESS,
    BEFORE_TABS,
    type Layout,
    partOf,
    pillOf,
    RAIL,
    rowOf,
    sheetRound,
    weightsOf,
    wideIn,
    writeAt,
} from "./layout.ts";
import { signAt } from "./pictures.ts";
import { fillWith, fourOf, lain, lineAt, lineRound, sheetWay } from "./shapes.ts";
import { TAB, tabRound, tabsIn } from "./sheet.ts";
import { motifAt, motifOf, wideOfMotif } from "./stickers.ts";
import { hasBar, seenIn, type Tone } from "./tones.ts";

/** How large the window's sign is. */
const SIGN = 20;

/** The title bar: the theme's mark, the buttons of the window, and between them the address or the tabs. */
export function titleIn(frame: Frame, layout: Layout): string {
    const { look, tones, wide } = frame;
    const { title, window, rail } = tones;
    const { title: high, rows } = layout.top;
    const isLeft = look.style.sidebar !== "end";
    const isApart = title !== window;
    // What is over the sidebar's own color goes with that, while the title bar has none and nothing is between them.
    const isWhole = isApart || hasRows(look) || look.style.sheet === "islands";
    const over = (isOnRail: boolean) => (isOnRail && !isWhole ? rail : title);
    return [
        isApart ? box(0, 0, wide, high, 0, painted(look, title.fill)) : "",
        markIn(frame, over(isLeft), high / 2),
        buttonsIn(frame, over(!isLeft), high / 2),
        rows ? rowsIn(frame, layout, rows) : addressIn(frame, title, isLeft ? RAIL + 15 : 143, wide - 109, high / 2),
    ].join("");
}

/** The rows under a title bar that has the tabs in it: what they are on, the tabs over it, and the address. */
function rowsIn(frame: Frame, { top }: Layout, rows: Room): string {
    const { look, tones } = frame;
    // They have the colors of the toolbar where that is a strip of them.
    const isStrip = isBarInRows(look) && look.style.barShape === "strip";
    const tone = isStrip ? tones.bar : tones.files;
    const tall = rowOf(look, 30);
    const y = hasRows(look) ? top.title - tall : (top.title - tall) / 2;
    const joins = hasRows(look) ? { tone } : undefined;
    const tabs = () => tabsIn(frame, { x: BEFORE_TABS, y, on: tones.title, joins });
    const address = () => addressIn(frame, tone, rows.x + 24, rows.x + rows.wide - 8, rows.y + ADDRESS / 2);
    return [
        hasRows(look) ? groundOf(frame, rows, tone, isStrip) : "",
        partOf(frame, "the tabs", tabs),
        partOf(frame, "the address", address),
    ].join("");
}

/** What the rows are on, of which the open tab is a part: a card where the files are on one, or else a strip. */
function groundOf(frame: Frame, rows: Room, tone: Tone, isStrip: boolean): string {
    const { look, tones } = frame;
    const isCard = isOnCards(look);
    const round = isCard ? sheetRound(look) : 0;
    const paint =
        isStrip && hasBar(tones)
            ? painted(look, tone.fill)
            : isStrip && !isCard
              ? filled(tone.panel)
              : fillWith(tone.sheet);
    // From one side of the window to the other they have no line at their ends.
    const room = isCard ? rows : { ...rows, x: -2, wide: rows.wide + 4 };
    const [x, y] = [BEFORE_TABS, rows.y - rowOf(look, 30)];
    const way = sheetWay(room, fourOf(round), { x, right: x + TAB, y, round: tabRound(frame) });
    const [ink, plain] = tone.line;
    return [
        isCard ? lain(look, rows, round, filled(tones.window.round)) : "",
        path(way, paint),
        plain > 0 ? path(way, `fill="none" stroke="${ink}" stroke-opacity="${n(plain)}"`) : "",
    ].join("");
}

/** What stands for the window at its corner: Glint's folder, or what the theme has in its place. */
function markIn(frame: Frame, tone: Tone, y: number): string {
    const motif = motifOf(frame.look.style.emblem);
    const x = 18;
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

/**
 * The ways back and forth from `start` on, and up to `end` the path to the folder with what searches in it: in a box, on a
 * line, or with nothing round them. All of it is written in the colors of `tone`, in a row round the line `middle`.
 */
function addressIn(frame: Frame, tone: Tone, start: number, end: number, middle: number): string {
    const { look, tones } = frame;
    const { address } = look.style;
    const ways = ["arrow-left", "arrow-right", "arrow-up", "rotate-cw"].map((name, at) =>
        signAt(frame, name, start + at * 32, middle, tone.text, 16, at === 1 ? 0.4 : 1),
    );
    const round = address === "pill" ? pillOf(look, "Controls") : roundOf(look, "Controls", 8);
    const isBox = address === "box" || address === "pill";
    const [, medium] = weightsOf(look);
    const from = start + 118;
    let x = from + 19;
    const step = (text: string, color: string, weight?: number) => {
        const more = signAt(frame, "chevron-right", x + 24, middle, tone.quiet, 12, 0.8);
        x += 38;
        const said = writeAt(look, text, x, middle, { color, weight });
        x += wideIn(look, text, 14, weight) - 6;
        return more + said;
    };
    const steps = [
        signAt(frame, "monitor", x, middle, tone.quiet),
        step("Drive (D:)", tone.quiet),
        step("Studio", tone.text, medium),
        signAt(frame, "chevron-right", x + 24, middle, tone.quiet, 12, 0.8),
    ];
    const search = Math.max(x + 40, from + (end - from) * 0.66);
    const room = { x: from, y: middle - 17, wide: end - from, high: 34 };
    const field = () =>
        isGlass(look, "field")
            ? glassIn(frame, "field", room, fourOf(Math.min(round, 17)), seenIn(tone, tone.glass), isOnWindow(frame))
            : box(from, room.y, room.wide, room.high, round, fillWith(tone.glass)) + lineRound(room, round, tone.line);
    return [
        ...ways,
        isBox ? field() : "",
        address === "line" ? box(from, middle + 16, room.wide, 1, 0, fillWith(tone.field)) : "",
        ...steps,
        lineAt(search, middle - 9, 1, 18, tone.line),
        signAt(frame, "search", search + 18, middle, tone.quiet),
        writeAt(look, "Search Studio", search + 32, middle, { color: tone.quiet, room: end - search - 40 }),
    ].join("");
}

/** Whether the address is on the window itself: on no title bar with a color of its own, and in no rows under one. */
const isOnWindow = ({ look, tones }: Frame): boolean =>
    look.style.tabs === "title" ? !hasRows(look) : tones.title === tones.window;

/** The buttons of the window: signs, or three dots. */
function buttonsIn(frame: Frame, tone: Tone, middle: number): string {
    const [low, large, close] = [84.8, 51.2, 17.6].map((off) => frame.wide - off);
    if (frame.look.style.buttons === "dots") {
        const colors = ["#febc2e", "#28c840", "#ff5f57"].map((color) => toldOn(frame, tone, color));
        return [low, large, close].map((x, at) => disc(x, middle, 6.5, filled(colors[at]))).join("");
    }
    const way =
        `M${n(low - 5)} ${n(middle)}h10M${n(large - 4.5)} ${n(middle - 4.5)}h9v9h-9z` +
        `M${n(close - 5)} ${n(middle - 5)}l10 10m0-10l-10 10`;
    return path(way, lined(tone.text, 1.1));
}
