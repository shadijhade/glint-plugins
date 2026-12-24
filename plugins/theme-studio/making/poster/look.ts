// The look of a theme while a poster of it is drawn, and the few shapes that all of the poster is made of.

import { inkOn } from "../check.ts";
import { colorsOf, contrast, fillOf, hexOf, isDark, middle, readable, rgbOf } from "../color.ts";
import { OPTIONS } from "../options.ts";
import { paletteOf, type Seen, sideOf, styleOf, type Theme } from "../theme.ts";

/** A theme as it is drawn from. */
export interface Look {
    readonly theme: Theme;
    readonly seen: Seen;
    /** All its options. What it says nothing about is as Glint comes. */
    readonly style: Readonly<Record<string, any>>;
    readonly isDark: boolean;
    /** What is drawn once and then called by its name, such as the way from one color to another. */
    readonly defs: Map<string, string>;
}

/** The options as Glint comes. */
const USUAL = Object.fromEntries(Object.entries(OPTIONS).map(([key, { usual }]) => [key, usual]));

/** What there is to know of a theme to draw one side of it. */
export function lookOf(theme: Theme, seen: Seen): Look {
    const isDarkSide = isDarkIn(theme, seen);
    const { scene, pattern } = { ...styleOf(theme), ...sideOf(theme, isDarkSide) };
    const own = Object.entries({ ...styleOf(theme), scene, pattern }).filter(([, value]) => value !== undefined);
    const style = { ...USUAL, ...Object.fromEntries(own) };
    return { theme, seen, style, isDark: isDarkSide, defs: new Map() };
}

/** Whether these are the colors of the dark side of `theme`: they are if most of what that side names is among them. */
function isDarkIn(theme: Theme, seen: Seen): boolean {
    const [light, dark] = [false, true].map((isDarkSide) => {
        const own = Object.entries(paletteOf(theme, isDarkSide));
        const isSame = ([key, fill]: [string, string]) => colorsOf(fill).join() === colorsOf(seen[key]).join();
        return own.filter(isSame).length / Math.max(1, own.length);
    });
    return dark === light ? isDark(seen.sheet) : dark > light;
}

// ---------------------------------------------------------------------------------------------------- Shapes

/** Where something is, and how large it is. */
export interface Room {
    readonly x: number;
    readonly y: number;
    readonly wide: number;
    readonly high: number;
}

/** How round each corner of a room is, from the upper left on and clockwise. */
export type Corners = readonly [number, number, number, number];

/** A number as short as it can be written. */
export const n = (value: number): string => String(Math.round(value * 100) / 100);

/** What a shape is filled with, where `much` from 0 to 1 is how little is seen through it. */
export const filled = (color: string, much = 1): string => `fill="${color}"${clear("fill", much)}`;

/** What the edge of a shape is drawn with. */
export const stroked = (color: string, wide = 1, much = 1): string =>
    `stroke="${color}" stroke-width="${n(wide)}"${clear("stroke", much)}`;

const clear = (of: string, much: number): string =>
    much < 1 ? ` ${of}-opacity="${Math.round(much * 1000) / 1000}"` : "";

/** A line with nothing in it. */
export const lined = (color: string, wide = 1, much = 1): string => `fill="none" ${stroked(color, wide, much)}`;

/** A box with corners that are all as round as each other. */
export const box = (x: number, y: number, wide: number, high: number, round: number, paint: string): string =>
    `<rect x="${n(x)}" y="${n(y)}" width="${n(wide)}" height="${n(high)}"` +
    `${round > 0 ? ` rx="${n(Math.min(round, wide / 2, high / 2))}"` : ""} ${paint}/>`;

/** A circle round (x, y). */
export const disc = (x: number, y: number, round: number, paint: string): string =>
    `<circle cx="${n(x)}" cy="${n(y)}" r="${n(round)}" ${paint}/>`;

/** Any shape, by the way round it. */
export const path = (way: string, paint: string): string => `<path d="${way}" ${paint}/>`;

/** The way round a room whose corners aren't all the same. */
export function cornered({ x, y, wide, high }: Room, [a, b, c, d]: Corners): string {
    const turn = (round: number, across: number, down: number) =>
        round > 0 ? `a${n(round)} ${n(round)} 0 0 1 ${n(across)} ${n(down)}` : "";
    return (
        `M${n(x + a)} ${n(y)}H${n(x + wide - b)}${turn(b, b, b)}V${n(y + high - c)}${turn(c, -c, c)}` +
        `H${n(x + d)}${turn(d, -d, -d)}V${n(y + a)}${turn(a, a, -a)}z`
    );
}

/** What is drawn from 0 on, at another place, in another size and turned by so many degrees. */
export const moved = (x: number, y: number, scale: number, inside: string, turn = 0): string =>
    `<g transform="translate(${n(x)} ${n(y)})${turn ? ` rotate(${n(turn)})` : ""}` +
    `${scale === 1 ? "" : ` scale(${Math.round(scale * 1e4) / 1e4})`}">${inside}</g>`;

/** `inside` as far as it is within this way round. Some programs lose a part of what is within three of these. */
export function clipped(look: Look, id: string, way: string, inside: string): string {
    look.defs.set(id, `<clipPath id="${id}">${path(way, 'fill="#000000"')}</clipPath>`);
    return `<g clip-path="url(#${id})">${inside}</g>`;
}

// ---------------------------------------------------------------------------------------------------- Colors

/** A color on the way from one to another: where it is from 0 to 1, and how little is seen through it there. */
type Stop = readonly [at: number, color: string, much: number];

/** What to paint with where a ground has one color or two. */
export function painted(look: Look, fill: string, much = 1): string {
    const { from, to, at = 180 } = fillOf(fill);
    if (!to) return filled(from, much);
    return shaded(
        look,
        [
            [0, from, much],
            [1, to, much],
        ],
        at,
    );
}

/** What to paint with to go through these colors, at so many degrees. 180 is down, and 90 to the right. */
export function shaded(look: Look, stops: readonly Stop[], at = 180): string {
    const id = `way-${stops.map(([at, color, much]) => `${n(at)}${color.slice(1)}${n(much)}`).join("-")}-${n(at)}`;
    const turn = ((at - 90) * Math.PI) / 180;
    const [x, y] = [Math.cos(turn) / 2, Math.sin(turn) / 2];
    const ends = `x1="${n(0.5 - x)}" y1="${n(0.5 - y)}" x2="${n(0.5 + x)}" y2="${n(0.5 + y)}"`;
    look.defs.set(id, `<linearGradient id="${id}" ${ends}>${stops.map(stopOf).join("")}</linearGradient>`);
    return `fill="url(#${id})"`;
}

const stopOf = ([at, color, much]: Stop): string =>
    `<stop offset="${n(at)}" stop-color="${color}"${clear("stop", much)}/>`;

/** Whether the files are on a card, and with them all else that is a part of the window. */
export const isOnCards = ({ style }: Look): boolean => ["card", "islands"].includes(style.sheet);

/**
 * Whether the tabs are in the title bar and there are rows under that, from one side of the window to the other, of which the
 * open one is a part. No tab goes on into a sheet of glass.
 */
export const hasRows = ({ style }: Look): boolean =>
    style.tabs === "title" && (style.sheet === "open" || style.glass !== "all");

/** Whether the toolbar is in these rows, under the address: where it is at the top and doesn't float. */
export const isBarInRows = (look: Look): boolean =>
    hasRows(look) && look.style.bar === "top" && look.style.barShape !== "floating";

/** The look that the open tab is drawn in, which can have another mark than the rest. */
export const lookOfTabs = (look: Look): Look =>
    look.style.tabMarks ? { ...look, style: { ...look.style, marks: look.style.tabMarks } } : look;

/** The color of what is written on `ground`. */
export const inkOf = ({ seen }: Look, ground: string): string => readable(seen[inkOn(seen, ground)], colorsOf(ground));

/** The ground of what is selected, as Glint has it: as much of its color as leaves what is written there readable. */
export function selectionOf({ seen, style }: Look): string {
    if (style.marks === "solid") return seen.selection;
    const [sheet, color] = [seen.sheet, seen.selection].map((fill) => rgbOf(middle(fill)));
    const between = (nth: number, share: number) => sheet[nth] + (color[nth] - sheet[nth]) * share;
    const of = (share: number) => hexOf([between(0, share), between(1, share), between(2, share)]);
    const reads = (ground: string) => contrast(seen.text, ground) >= 4.5 && contrast(seen.quiet, ground) >= 3;
    // However little that is, it is to be seen.
    let most = of(0.12);
    for (let step = 3; step <= 24 && reads(of(step / 24)); step += 1) most = of(step / 24);
    return most;
}

/** What the name is painted with: the accent where that goes from one color to another, or else what all words are. */
export function nameFill(look: Look): string {
    const { accent, window } = look.seen;
    const reads = colorsOf(accent).every((color) => colorsOf(window).every((ground) => contrast(color, ground) > 3));
    return colorsOf(accent).length > 1 && reads ? accent : inkOf(look, window);
}

// ---------------------------------------------------------------------------------------------------- Edges and cards

const TIMES: Readonly<Record<string, number>> = { square: 0, slight: 0.5, soft: 1, round: 1.5, full: 2 };

/** How round a part is that is `usual` in Glint as it comes: "Sheet", "Rows", "Tabs", "Controls" or "Bar". */
export const roundOf = ({ style }: Look, part: string, usual: number, most = 100): number =>
    Math.min(most, usual * (TIMES[style[`corner${part}`] || style.corners] ?? 1));

/** What the edges of the window's parts are drawn with: nothing where the theme has no lines. */
export function edgeOf({ seen, style }: Look, times = 1): string {
    const wide = { none: 0, bold: 2 }[style.lines as string] ?? 1;
    return wide === 0 ? "" : stroked(seen.line, wide * times);
}

/** A part that lies on another, or floats over it: its shadow, its ground and its edge. */
export function card(look: Look, { x, y, wide, high }: Room, round: number, paint: string, over = RESTS): string {
    const edge = edgeOf(look);
    return (
        shadow(look, { x, y, wide, high }, round, over) +
        box(x, y, wide, high, round, paint) +
        (edge && box(x + 0.5, y + 0.5, wide - 1, high - 1, round - 0.5, `fill="none" ${edge}`))
    );
}

/** How far above the rest something is, by the depth of the theme: how black its shadow is there, how low and how soft. */
interface Over {
    readonly soft: Shade;
    readonly deep: Shade;
    /** How far a shadow with a sharp edge is to the side and down. */
    readonly hard: number;
}
type Shade = readonly [light: number, dark: number, down: number, soft: number];

/** What rests on the window, what floats over it, and what stands before all of the poster. */
export const RESTS: Over = { soft: [0.13, 0.45, 2, 4], deep: [0.26, 0.6, 7, 10], hard: 2 };
export const FLOATS: Over = { soft: [0.2, 0.5, 6, 9], deep: [0.4, 0.65, 14, 17], hard: 4 };
export const STANDS: Over = { soft: [0.2, 0.45, 15, 27], deep: [0.55, 0.55, 27, 39], hard: 12 };

/** The shadow of a room. */
export function shadow(look: Look, { x, y, wide, high }: Room, round: number, over: Over): string {
    const { seen, style, isDark } = look;
    if (style.depth === "none") return "";
    if (style.depth === "hard") return box(x + over.hard, y + over.hard, wide, high, round, filled(seen.text));
    const [light, dark, down, soft] = style.depth === "deep" ? over.deep : over.soft;
    return softened(look, { x, y: y + down, wide, high }, Math.max(round, down), soft, isDark ? dark : light);
}

/** Black all round a room, and less and less of it further out. Its middle is left out, as nobody would see it. */
function softened(look: Look, { x, y, wide, high }: Room, round: number, soft: number, much: number): string {
    const [inner, outer] = [Math.floor(Math.min(round, wide / 2, high / 2)), Math.round(soft * 2.2)];
    const size = inner + outer;
    const stops = Array.from({ length: 11 }, (_, at) => {
        const share = at < 10 ? 1 / (1 + Math.exp(((size * at) / 10 - inner) / (soft * 0.55))) : 0;
        return stopOf([at / 10, "#000000", 1 - (1 - much) ** share]);
    });
    // Its start, its middle and its end, where one goes to the right or down: where each begins and how long it is.
    const parts = (start: number, long: number) => [
        [start - outer, size],
        [start + inner, long - inner * 2],
        [start + long - inner, size],
    ];
    const drawn = parts(x, wide).flatMap(([left, across], column) =>
        parts(y, high).map(([top, down], row) => {
            if (column === 1 && row === 1) return "";
            const isSide = column === 1 || row === 1;
            const [kind, a, b] = [isSide ? "linear" : "radial", 1 - column / 2, 1 - row / 2];
            const way = isSide ? `x1="${a}" y1="${b}" x2="${1 - a}" y2="${1 - b}"` : `cx="${a}" cy="${b}" r="1"`;
            const id = `dark-${[inner, soft, much, column, row].map(n).join("-")}`;
            look.defs.set(id, `<${kind}Gradient id="${id}" ${way}>${stops.join("")}</${kind}Gradient>`);
            // Where two of these meet there is no line, as their edges aren't softened.
            return box(left, top, across, down, 0, `fill="url(#${id})" shape-rendering="crispEdges"`);
        }),
    );
    return drawn.join("");
}
