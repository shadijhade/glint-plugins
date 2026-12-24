// The colors of each part of a window, as Glint works them out from the few that a theme names: what is written on a
// part, how plain its lines and marks are, and how much is seen through what lies on it.

import { colorsOf, contrast, hexOf, light, type Rgb, rgbOf } from "../../color.ts";
import type { Look } from "../../poster/look.ts";
import { type Palette, paletteOf } from "../../theme.ts";

/** A color, and how little is seen through it, from 0 to 1. */
export type Paint = readonly [color: string, much: number];

/** The colors of one part of the window. */
export interface Tone {
    /** What the part is called. No other one has the name. */
    readonly id: string;
    readonly isDark: boolean;
    /** What it is filled with, which can go from one color to another, and the one color that is nearest to that. */
    readonly fill: string;
    readonly round: string;
    /** What its words are on. */
    readonly ground: string;
    readonly text: string;
    readonly quiet: string;
    readonly accent: string;
    readonly folder: string;
    readonly panel: string;
    readonly card: string;
    /** What a sheet that lies on it is covered with. */
    readonly sheet: Paint;
    /** A line round something, a line between two things, and one round a field. */
    readonly line: Paint;
    readonly border: Paint;
    readonly field: Paint;
    readonly glass: Paint;
    readonly hover: Paint;
    readonly open: Paint;
    readonly selected: Paint;
}

/** The colors of all parts. */
export interface Tones {
    readonly files: Tone;
    readonly window: Tone;
    readonly title: Tone;
    readonly rail: Tone;
    readonly bar: Tone;
    /** Those of a card with a file, and of what is marked with a whole color. */
    readonly card: Tone;
    readonly mark: Tone;
    /** Those of the head, where it has a color behind it. */
    readonly head?: Tone;
}

/** How well a text has to be read, and one that stands back. */
const [READS, QUIETLY] = [4.5, 3];
export const [BLACK, WHITE] = ["#000000", "#ffffff"];

/** The color so far on the way from one to another, as a screen mixes them. */
export function toward(from: string, to: string, share: number): string {
    const [start, end] = [rgbOf(from), rgbOf(to)];
    return hexOf(start.map((part, at) => part + (end[at] - part) * share) as unknown as Rgb);
}

/** The color in the middle of a ground. */
function midOf(fill: string): string {
    const [from, to] = colorsOf(fill);
    return to ? toward(from, to, 0.5) : from;
}

/** How well `color` is read on a ground where that is hardest. */
export const worst = (fill: string, color: string): number =>
    Math.min(...colorsOf(fill).map((ground) => contrast(color, ground)));

/** Whether what is on a ground has to be light. */
const isDarkFill = (fill: string): boolean => worst(fill, WHITE) >= worst(fill, BLACK);

const STEPS = Array.from({ length: 21 }, (_, step) => step / 20);

/** `color` as it is read on all of `fill`: nearer to black or to white only as far as that takes. */
export function readOn(color: string, fill: string, least = READS): string {
    const end = isDarkFill(fill) ? WHITE : BLACK;
    return STEPS.map((share) => toward(color, end, share)).find((one) => worst(fill, one) >= least) ?? end;
}

/** `fill` as Glint has it for a ground in the dark or the light: no middle tone, on which no text could be read. */
function groundOf(fill: string, isDark: boolean): string {
    const [ink, end] = isDark ? [WHITE, BLACK] : [BLACK, WHITE];
    const change = (color: string) =>
        STEPS.map((share) => toward(color, end, share)).find((one) => contrast(one, ink) >= 9) ?? end;
    return fill.replace(/#[\da-f]{6}/gi, change);
}

/** How much of `color` there can be on `ground` for `text` to be read, up to `most`. */
function mostOf(ground: string, color: string, text: string, least: number, most: number): number {
    const shares = Array.from({ length: 25 }, (_, step) => (most * step) / 24);
    const over = shares.findIndex((share) => contrast(text, toward(ground, color, share)) < least);
    return over < 0 ? most : shares[Math.max(0, over - 1)];
}

/** How much of `color` there can be behind what is written in these colors. */
export const boundedIn = ({ round, text, quiet }: Tone, color: string, most: number): number =>
    Math.min(mostOf(round, color, text, READS, most), mostOf(round, color, quiet, QUIETLY, most));

/** How much of the accent there can be behind the words of a head. */
export const washIn = ({ ground, accent, text, quiet }: Tone): number =>
    Math.min(mostOf(ground, accent, text, READS, 0.34), mostOf(ground, accent, quiet, QUIETLY, 0.34));

// ------------------------------------------------------------------------------------------------- From a few to all

/** Which color a part has by how plain the lines of the theme are: a line, a line between two things, and a field's. */
const LINES: Readonly<Record<string, readonly [number, number, number?]>> = {
    none: [0, 0],
    clear: [0.24, 0.26, 0.4],
    bold: [0.88, 0.86, 0.9],
};

/** What a part's colors are made from. */
interface Grounds {
    id: string;
    isDark: boolean;
    fill: string;
    ground: string;
    paper: string;
    panel: string;
    text: string;
    quiet: string;
    accent: string;
    folder: string;
    sheet?: Paint;
    card?: string;
    /** Whether all of it has the one color, so that nothing on it is marked with the theme's. */
    isWhole?: boolean;
}

/** All colors of a part from those. */
function toneOf({ style, theme }: Look, palette: Palette, from: Grounds): Tone {
    const { id, isDark, fill, ground, paper, panel, text, quiet, accent, folder } = from;
    const raised = (share: number): Paint => [toward(ground, text, share), 1];
    const [line, border, field]: readonly Paint[] = [
        [text, isDark ? 0.08 : 0.09],
        raised(isDark ? 0.09 : 0.11),
        raised(isDark ? 0.18 : 0.2),
    ];
    const shares = LINES[style.lines];
    const own = style.lines === "none" ? undefined : palette.line;
    const [more, between, round = 0] = shares ?? [];
    const { selection } = theme.style?.[isDark ? "dark" : "light"] ?? {};
    const reads = (color: string) =>
        Math.min(mostOf(ground, color, text, READS, 1), mostOf(ground, color, quiet, QUIETLY, 1));
    return {
        ...{ id, isDark, fill, round: midOf(fill), ground, text, quiet, accent, folder, panel },
        card: from.card ?? (isDark ? toward(ground, text, 0.03) : paper),
        sheet: from.sheet ?? [ground, 0.9],
        line: own ? [own, 1] : more === undefined ? line : [text, more],
        border: own ? [own, 1] : between === undefined ? border : [toward(ground, text, between), between && 1],
        field: own ? [own, 1] : round ? raised(round) : field,
        glass: isDark ? [text, 0.08] : [paper, 0.62],
        hover: [text, isDark ? 0.07 : 0.055],
        open: [text, isDark ? 0.09 : 0.075],
        selected:
            selection && !from.isWhole
                ? [midOf(selection), Math.max(0.12, reads(midOf(selection)))]
                : [accent, isDark ? 0.17 : 0.11],
    };
}

/** How much of the window the sheet covers, where it covers `usual` as Glint comes. */
function covers(through: number, usual: number): number {
    const more = through / 50;
    return more <= 1 ? 1 - (1 - usual) * more : usual + (Math.min(0.35, usual) - usual) * (more - 1);
}

/** The color that looks as `sheet` does where it covers so much of `under`. */
function veilOver(sheet: string, under: string, cover: number): string {
    if (cover <= 0) return sheet;
    const back = rgbOf(under);
    return hexOf(rgbOf(sheet).map((part, at) => (part - (1 - cover) * back[at]) / cover) as unknown as Rgb);
}

/** What is behind the head of a theme: a color that it names for it is there of its own accord. */
export const coverOf = ({ style, theme, isDark }: Look): string =>
    style.headCover === "none" && paletteOf(theme, isDark).head ? "block" : style.headCover;

/** The colors of all parts of the window. */
export function tonesOf(look: Look): Tones {
    const { theme, seen, style, isDark } = look;
    const palette = paletteOf(theme, isDark);
    const isOpen = style.sheet === "open";
    // A dark window round light files, or a light one round dark ones.
    const isTurned = !isOpen && palette.window !== undefined && isDarkFill(seen.window) !== isDark;
    const window = groundOf(seen.window, isDark !== isTurned);
    const round = midOf(window);
    const sheet = isOpen ? round : groundOf(seen.sheet, isDark);
    const panel = groundOf(seen.panel, isDark);
    const grounds = [sheet, panel, ...(isTurned ? [] : colorsOf(window))];
    const hardest = grounds.reduce((one, other) => (light(one) > light(other) === isDark ? one : other));
    const accent = readOn(colorsOf(seen.accent)[0], hardest);
    const hasGrounds = ["window", "sheet", "panel", "text", "quiet"].some((key) => palette[key]);
    const cover = covers(style.seeThrough, hasGrounds ? 0.9 : isDark ? 0.034 : 0.58);
    const files = toneOf(look, palette, {
        ...{ id: "files", isDark, fill: window, ground: sheet, panel, accent },
        paper: isOpen && !isDark ? toward(sheet, WHITE, 0.6) : sheet,
        text: readOn(seen.text, hardest),
        quiet: readOn(seen.quiet, hardest),
        folder: palette.folder ? readOn(seen.folder, sheet, 1.5) : seen.folder,
        sheet: isOpen ? [round, 0] : hasGrounds && style.seeThrough === 50 ? [sheet, 0.9] : veiled(),
        card: palette.card,
    });
    function veiled(): Paint {
        return [veilOver(sheet, round, cover), cover];
    }

    /** A part with a color of its own. What is `isWhole` has it everywhere. */
    const apart = (id: string, fill: string, isWhole: boolean): Tone => {
        const [on, isDarkPart] = [midOf(fill), isDarkFill(fill)];
        const isRead = palette.text && worst(fill, palette.text) >= READS;
        const text = isRead ? palette.text : readOn(toward(on, isDarkPart ? WHITE : BLACK, 0.92), fill);
        const paper = toward(on, WHITE, isDarkPart ? 0.045 : 0.6);
        return toneOf(look, palette, {
            ...{ id, isDark: isDarkPart, fill, paper, text, isWhole },
            ground: isWhole ? on : paper,
            panel: isWhole ? on : toward(on, WHITE, isDarkPart ? 0.09 : 0.8),
            quiet: readOn(toward(text, on, 0.32), fill),
            accent: readOn(palette.accent ? colorsOf(palette.accent)[0] : accent, fill),
            folder: palette.folder ? readOn(palette.folder, fill, 1.5) : seen.folder,
        });
    };
    const around = isTurned ? apart("window", window, false) : { ...files, id: "window" };
    const fills: Readonly<Record<string, string | undefined>> = { ink: files.text, accent: seen.accent };
    const bar = palette.toolbar ?? fills[style.barFill];
    const behind = coverOf(look);
    const head = ["block", "card"].includes(behind) ? (palette.head ?? seen.accent) : undefined;
    const name = head ?? (behind === "scene" ? palette.head : undefined);
    return {
        files,
        window: around,
        title: palette.title ? apart("title", palette.title, false) : around,
        rail: palette.sidebar ? apart("rail", palette.sidebar, false) : around,
        bar: bar ? apart("bar", bar, true) : { ...files, id: "bar" },
        card: palette.card ? { ...apart("card", palette.card, true), card: palette.card } : files,
        mark: apart("mark", palette.selection ?? seen.accent, true),
        head: name ? apart("head", name, true) : undefined,
    };
}

/** Whether the toolbar has a color of its own. */
export const hasBar = ({ bar, files }: Tones): boolean => bar.id === "bar" && bar.fill !== files.fill;

/** The color that is seen where a part of the window is covered with this paint. */
export const seenIn = ({ round }: Tone, [color, much]: Paint): string => toward(round, color, much);

/** What `on` a theme names isn't seen as it is named, since nothing could be read there: what it is instead. */
export function movedIn(look: Look): string[] {
    const palette = paletteOf(look.theme, look.isDark);
    const { files, window } = tonesOf(look);
    const now: Readonly<Record<string, string>> = {
        window: window.fill,
        sheet: files.ground,
        panel: files.panel,
        text: files.text,
        quiet: files.quiet,
        accent: files.accent,
        folder: files.folder,
    };
    return Object.entries(now).flatMap(([key, color]) => {
        const said = palette[key] && colorsOf(palette[key]).slice(0, key === "accent" ? 1 : 2);
        const isOpen = key === "sheet" && look.style.sheet === "open";
        return !said || isOpen || said.join().toLowerCase() === colorsOf(color).join() ? [] : [`${key} as ${color}`];
    });
}
