// What a maker of drawings is, and how large the drawings are.

import type { Dice } from "../chance.ts";
import { drawing, graded, type Point, type Stop, tag } from "./svg.ts";

/** What a drawing is for: behind the window, a tile that is laid all over it, or behind the folder's name. */
export type Use = "scene" | "pattern" | "head";

/** Something about a drawing that can be more or less. */
export interface Slider {
    id: string;
    label: string;
    least: number;
    most: number;
    usual: number;
    step?: number;
}

/** What a drawing is made with. The same gives the same drawing. */
export interface How {
    use: Use;
    seed: number;
    values: Readonly<Record<string, number>>;
}

/** Makes one kind of drawing, as an SVG in the colors of whatever theme it is in. */
export interface Maker {
    id: string;
    label: string;
    detail: string;
    uses: readonly Use[];
    sliders: readonly Slider[];
    draw(how: How): string;
}

/** How large a scene is. It stands at the foot of the window, and is cut at its sides or its top. */
export const SCENE = { wide: 1600, high: 1000 } as const;

/**
 * How large a head is. Its end is always seen, and how much is seen before it depends on how wide the window is. Before
 * `from` there is nothing, as that would be behind the folder's name.
 */
export const HEAD = { from: 1000, wide: 2000, high: 100 } as const;

/** `parts` behind the head, softly gone toward the folder's name, and all of them there at its end. */
export const behindName = (defs: string, ...parts: readonly string[]): string =>
    fading(HEAD, { from: [HEAD.from, 0], to: [1700, 0], halfway: 0.2 }, defs, parts);

/** `parts` behind the window, softly gone toward its upper left, and all of them there at its lower right. */
export const behindWindow = (defs: string, ...parts: readonly string[]): string =>
    fading(SCENE, { from: [250, 0], to: [1150, 900], halfway: 0.5 }, defs, parts);

/**
 * `parts` as a tile, with so much of their colors. It is under all words: the more it covers, the weaker it has to be.
 * The color of the text is that of the pattern.
 */
export function tiled(wide: number, high: number, much: number, defs: string, ...parts: readonly string[]): string {
    const all = [defs && tag("defs", {}, defs), tag("g", { opacity: much }, parts.join(""))];
    return drawing(wide, high, ...all).replaceAll("'@text", "'@color");
}

/** Where nothing of a drawing is there and where all of it is, and how much of it halfway between them. */
interface Fade {
    from: Point;
    to: Point;
    halfway: number;
}

function fading({ wide, high }: typeof HEAD | typeof SCENE, fade: Fade, defs: string, parts: readonly string[]) {
    const all = { width: wide, height: high };
    const stops: readonly Stop[] = [
        [0, "#ffffff", 0],
        [0.5, "#ffffff", fade.halfway],
        [1, "#ffffff"],
    ];
    const light = graded("gone", stops, fade.from, fade.to) + tag("rect", { ...all, fill: "url(#gone)" });
    const mask = tag("mask", { id: "fade", maskUnits: "userSpaceOnUse", x: 0, y: 0, ...all }, light);
    return drawing(wide, high, tag("defs", {}, defs + mask), tag("g", { mask: "url(#fade)" }, parts.join("")));
}

/** Where something is in a tile that reaches so far from its middle: there, and beyond each edge that it goes over. */
export function repeated(x: number, y: number, reach: number, wide: number, high = wide): Point[] {
    const over = (place: number, side: number) =>
        [0, -side, side].map((by) => place + by).filter((at) => at > -reach && at < side + reach);
    return over(x, wide).flatMap((x) => over(y, high).map((y): Point => [x, y]));
}

/** The place in `all` of what is thrown. Each has its own chance: one with 8 comes twice as often as one with 4. */
export function oftenOf(throws: Dice, all: readonly { readonly often: number }[]): number {
    let left = throws.next() * all.reduce((sum, { often }) => sum + often, 0);
    const last = all.length - 1;
    return all.findIndex(({ often }, at) => (left -= often) < 0 || at === last);
}

/** What a slider is made of: its name, its words, and its least, its most and its usual value. */
export const slider = (id: string, label: string, least: number, most: number, usual: number, step = 1): Slider => ({
    id,
    label,
    least,
    most,
    usual,
    step,
});
