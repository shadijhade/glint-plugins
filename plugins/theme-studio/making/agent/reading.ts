// Which words of a window are hard to read because something is drawn behind them. The colors alone don't tell that: it is
// measured in a picture of the window without its words, where each of them stands.

import { drawingFor, sizeOf } from "../poster/drawings.ts";
import { lookOf } from "../poster/look.ts";
import type { Theme } from "../theme.ts";
import type { Desk, Pixels, Sides } from "./desk.ts";
import { quotedAll, SIDES, type SideName } from "./said.ts";
import { type Said, type Unsaid, unsaidIn } from "./window/index.ts";

/** Words that something lies behind. */
export interface Weak {
    readonly part: string;
    readonly text: string;
    /** The contrast where it is worst, and what it should have. */
    readonly ratio: number;
    readonly least: number;
    /** From where to where in the window it is so. */
    readonly from: number;
    readonly to: number;
}

/** How bright each amount of red, green or blue is. */
const LIGHT = Array.from({ length: 256 }, (_, much) => {
    const share = much / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
});

const lightOf = (red: number, green: number, blue: number): number =>
    LIGHT[red] * 0.2126 + LIGHT[green] * 0.7152 + LIGHT[blue] * 0.0722;

const ratioOf = (one: number, other: number): number => (Math.max(one, other) + 0.05) / (Math.min(one, other) + 0.05);

/**
 * The contrast that words need. It is less where they are large, and where they stand back: Glint itself leaves no more
 * to those where a drawing is behind them.
 */
const leastFor = ({ size, weight, isQuiet }: Said): number =>
    isQuiet || size >= 24 || (size >= 18.5 && weight >= 700) ? 3 : 4.5;

/** So much less than they need is told: a little less is seen by nobody, and in Glint a window is never quite as here. */
const MUCH_LESS = 0.87;
/** And so much less than most of the word has: where it is the same all over, the colors are too much alike. */
const THAN_THE_REST = 0.8;

/** What a `share` of `all` is less than. */
function under(all: number[], share: number): number {
    all.sort((one, other) => one - other);
    return all[Math.min(all.length - 1, Math.floor(all.length * share))];
}

/** Which of its words something in this picture of a window makes hard to read. */
export function weakIn({ words, wide }: Unsaid, { data, width, height }: Pixels): Weak[] {
    const scale = width / wide;
    const within = (at: number, most: number) => Math.round(Math.min(most, Math.max(0, at * scale)));
    return words.flatMap((said): Weak[] => {
        const { text, part, room, color } = said;
        const parts = /^#(..)(..)(..)/
            .exec(color)
            ?.slice(1)
            .map((pair) => parseInt(pair, 16));
        if (!parts) return [];
        const own = lightOf(parts[0], parts[1], parts[2]);
        const [top, foot] = [within(room.y, height), within(room.y + room.high, height)];
        const left = within(room.x, width);
        const least = leastFor(said);
        const columns = Array.from({ length: Math.max(0, within(room.x + room.wide, width) - left) }, (_, across) =>
            Array.from({ length: Math.max(0, foot - top) }, (_, down) => {
                const at = ((top + down) * width + left + across) * 4;
                return ratioOf(own, lightOf(data[at], data[at + 1], data[at + 2]));
            }),
        );
        const all = columns.flat();
        if (all.length === 0) return [];
        const [ratio, usual] = [under(all, 0.05), under(all, 0.9)];
        if (ratio >= least * MUCH_LESS || ratio > usual * THAN_THE_REST) return [];
        const low = columns.flatMap((column, across) => (under(column, 0.2) < least * MUCH_LESS ? [across] : []));
        const at = (across: number) => (left + across) / scale;
        return [{ part, text, ratio, least, from: at(low[0] ?? 0), to: at((low.at(-1) ?? columns.length - 1) + 1) }];
    });
}

/** Where a header's drawing has what is at `x` in the window: it is as high as the header, and kept at its end. */
function inHead(theme: Theme, sides: Sides, side: SideName, { head }: Unsaid): ((x: number) => number) | undefined {
    const look = lookOf(theme, sides[side]);
    const own = look.style.headCover === "scene" ? drawingFor(look, "head") : undefined;
    if (!own || head.high === 0) return undefined;
    const [across, down] = sizeOf(own);
    return (x) => across - ((head.x + head.wide - x) * down) / head.high;
}

/** The words of one part of the window, in a line that says where something lies behind them. */
function lineOf(where: string, all: readonly Weak[], place?: (x: number) => number): string {
    const [worst, ...others] = all.toSorted((one, other) => one.ratio / one.least - other.ratio / other.least);
    const names = [worst, ...others.slice(0, 2)].map(({ text }) => text);
    const more = others.length > 2 ? ` and ${others.length - 2} more` : "";
    const [from, to] = [worst.from, worst.to].map((x) => Math.round(place ? place(x) : x));
    const spot = place ? `x ${from} to ${to} of the drawing “head”` : `x ${from} to ${to} of the window`;
    return `${where}: ${quotedAll(names)}${more}: ${worst.ratio.toFixed(1)}, and needs ${worst.least}, at ${spot}`;
}

/**
 * Which words are hard to read because something is drawn behind them, on both sides of a theme. The header is also
 * looked at where there is little room for it, as names run farther into its drawing there.
 */
export async function covered(
    theme: Theme,
    sides: Sides,
    pixelsOf: (svg: string) => Promise<Pixels>,
): Promise<string[]> {
    const sights = SIDES.flatMap((side) => [false, true].map((isNarrow) => ({ side, isNarrow })));
    const all = sights.map(async ({ side, isNarrow }) => {
        const picture = unsaidIn(theme, side === "dark", sides[side], isNarrow);
        const weak = weakIn(picture, await pixelsOf(picture.svg));
        return { side, isNarrow, weak, place: inHead(theme, sides, side, picture) };
    });
    const lines: string[] = [];
    for (const { side, isNarrow, weak, place } of await Promise.all(all)) {
        for (const [part, words] of Map.groupBy(weak, ({ part }) => part)) {
            const isHead = part === "the header";
            if (isNarrow && !isHead) continue;
            const where = `${side}, ${part}${isNarrow ? " of a small window" : ""}`;
            lines.push(lineOf(where, words, isHead ? place : undefined));
        }
    }
    return lines;
}

/** The same of the look that is being made. Nothing is told where Glint can't make the pictures for it. */
export const lost = (desk: Desk): Promise<string[]> =>
    covered(desk.work.theme, desk.work.sides, (svg) => desk.pixels(svg)).catch(() => []);
