// A theme as a poster to show around: its name, a window in its look and its colors, on a ground of its own art. Or only
// that window.

import { fullFolder } from "./poster/folders.ts";
import { groundOf, sceneOf } from "./poster/ground.ts";
import { cased, weightOf } from "./poster/head.ts";
import {
    box,
    clipped,
    inkOf,
    type Look,
    lookOf,
    moved,
    n,
    nameFill,
    painted,
    type Room,
    shadow,
    STANDS,
} from "./poster/look.ts";
import { windowRound } from "./poster/parts.ts";
import { stripOf } from "./poster/strip.ts";
import type { Stage } from "./poster/tunes.ts";
import { windowOf } from "./poster/window.ts";
import { airBefore, fitted, isFromRight, say, wideOf, wrapped } from "./poster/words.ts";
import type { Seen, Theme } from "./theme.ts";

/** How a poster stands: 1600 by 900, or 1080 by 1350. */
export type Shape = "wide" | "tall";

/** How large a poster is and where its parts are. */
interface Plan {
    wide: number;
    high: number;
    /** How far words are from its edges. */
    edge: number;
    /** How much of its height the name can have, how large it is at most, and on how many lines. */
    name: { high: number; most: number; lines: number };
    /** What is said under the name: how large who made it is and the line about the theme, and how wide that can be. */
    said: { by: number; about: number; wide: number; lines: number };
    /** Where the window begins, how high the colors at the foot are, and how large the folder is. */
    left: number;
    strip: number;
    folder: number;
}

const PLANS: Readonly<Record<Shape, Plan>> = {
    wide: {
        wide: 1600,
        high: 900,
        edge: 64,
        name: { high: 246, most: 320, lines: 2 },
        said: { by: 27, about: 20, wide: 332, lines: 6 },
        left: 430,
        strip: 88,
        folder: 330,
    },
    tall: {
        wide: 1080,
        high: 1350,
        edge: 60,
        name: { high: 430, most: 330, lines: 3 },
        said: { by: 33, about: 25, wide: 960, lines: 3 },
        left: 176,
        strip: 140,
        folder: 330,
    },
};

/** What is `drawn`, as a picture of this size. */
const written = ({ defs }: Look, wide: number, high: number, drawn: string): string =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wide} ${high}" width="${wide}" height="${high}">` +
    `<defs>${[...defs.values()].join("")}</defs>${drawn}</svg>`;

/** `theme` as a picture to show around. `by` says who made it and can be empty, `made` is a small line at the foot. */
export function poster(theme: Theme, seen: Seen, shape: Shape, words: { by: string; made: string }): string {
    const look = lookOf(theme, seen);
    const plan = PLANS[shape];
    const { wide, high, edge, strip } = plan;
    const isBeside = shape === "wide";
    const foot = high - strip;
    const name = nameOf(look, plan);
    const said = saidOf(look, plan, words.by, name.foot + Math.max(isBeside ? 72 : 64, name.tail + 46));
    const top = isBeside ? name.foot + 34 : said.foot + 44;
    const stage: Stage = {
        wide,
        high,
        top,
        foot,
        words: { right: isBeside ? name.right + 56 : wide, foot: isBeside ? said.foot + 32 : top + 64 },
        said: said.room,
    };
    // The folder of a tall poster is over the sidebar, which can be at either side.
    const isEnd = !isBeside && look.style.sidebar === "end";
    const size = isBeside ? Math.min(plan.folder, foot + 12 - said.foot) : plan.folder;
    const free = edge - 14 + (plan.folder - size) / 3;
    const y = foot + 40 - size;
    const drawn = [
        groundOf(look, stage),
        ...framed(look, stage, isEnd ? edge : plan.left, isBeside ? foot : y + 14, name.drawn),
        said.drawn,
        fullFolder(look, isEnd ? wide - free - size : free, y, size),
        stripOf(look, { x: 0, y: foot, wide, high: strip }, words.made),
    ];
    return written(look, wide, high, drawn.join(""));
}

/** How large a window is that is drawn alone. */
export const ALONE = { wide: 800, high: 500 };

/** Only the window, for what can be done with a drawing and not with a window that Glint draws. */
export function drawnWindow(theme: Theme, seen: Seen): string {
    const look = lookOf(theme, seen);
    const { wide, high } = ALONE;
    const isClear = sceneOf(look) !== undefined;
    const nothing = { x: 0, y: 0, wide: 0, high: 0 };
    const behind = isClear
        ? groundOf(look, { wide, high, top: 0, foot: high, words: { right: 0, foot: 0 }, said: nothing })
        : box(0, 0, wide, high, 0, painted(look, seen.window));
    return written(look, wide, high, behind + windowOf(look, { wide, high, free: high, isClear }));
}

/**
 * The name, and before it the window, from `left` on and over the edge of the poster at its right. Its sidebar is empty
 * from `free` on, where the folder is.
 */
function framed(look: Look, { wide, high, top, foot }: Stage, left: number, free: number, name: string): string[] {
    const [across, down] = [wide - left, foot - top];
    const scale = Math.max(1.14, Math.min(1.5, down / 430, across / 690));
    const round = windowRound(look) * scale;
    const isClear = sceneOf(look) !== undefined;
    const behind = name + shadow(look, { x: left, y: top, wide: across + 90, high: down + 90 }, round, STANDS);
    const view = { wide: across / scale, high: down / scale, free: (free - top) / scale, isClear };
    // What is seen through a window is neither the name nor the window's own shadow.
    const r = n(round);
    const beside = `M0 0H${wide}V${n(top)}H${n(left + round)}a${r} ${r} 0 0 0 -${r} ${r}V${high}H0z`;
    return [isClear ? clipped(look, "beside", beside, behind) : behind, moved(left, top, scale, windowOf(look, view))];
}

/** The name at the top, as large as it can be, where it ends, and how far down it goes over what is said under it. */
function nameOf(look: Look, plan: Plan): { drawn: string; foot: number; right: number; tail: number } {
    const { wide, edge, name, said } = plan;
    const font = look.theme.headFont ?? look.theme.font;
    const weight = weightOf(look);
    const text = cased(look, look.theme.name.trim());
    const { lines, size, rise, step, drop } = fitted(text, { font, weight, wide: (wide - edge * 2) * 0.97, ...name });
    const isRight = isFromRight(text);
    const words = {
        size,
        paint: painted(look, nameFill(look)),
        font,
        weight,
        at: isRight ? ("right" as const) : undefined,
    };
    const drawn = lines.map((line, nth) => {
        const x = isRight ? wide - edge : edge - airBefore(line, font) * size;
        return say(line, x, edge + rise + nth * step, words);
    });
    const longest = Math.max(...lines.map((line) => wideOf(line, font, weight))) * size;
    const over = [...lines.at(-1)!].filter((_, at, all) => {
        return wideOf(all.slice(0, at).join(""), font, weight) * size < said.wide;
    });
    return {
        drawn: drawn.join(""),
        foot: edge + rise + (lines.length - 1) * step + drop,
        right: isRight ? wide : edge + longest,
        tail: over.some((letter) => /[gjpqyQ]/.test(letter)) ? size * 0.22 : 0,
    };
}

/** Who made it and what the theme says about itself, where that is and where it ends. */
function saidOf(look: Look, plan: Plan, by: string, y: number): { drawn: string; foot: number; room: Room } {
    const { theme, seen } = look;
    const { edge, said } = plan;
    const lines = [
        ...linesOf(by, said.by, said.wide, 2, theme.font).map((line) => ({ line, size: said.by, weight: 600 })),
        ...linesOf(theme.about ?? "", said.about, said.wide, said.lines, theme.font).map((line) => ({
            line,
            size: said.about,
            weight: 400,
        })),
    ];
    let foot = y;
    const drawn = lines.map(({ line, size, weight }, nth) => {
        // Between the two there is a little more air.
        if (nth > 0) foot += size * (size === lines[nth - 1].size ? 1.4 : 1.85);
        const words = { size, weight, color: inkOf(look, seen.window), font: theme.font };
        return isFromRight(line)
            ? say(line, edge + said.wide, foot, { ...words, at: "right" })
            : say(line, edge, foot, words);
    });
    const high = lines.length > 0 ? foot - y + said.by : 0;
    const longest = Math.max(0, ...lines.map(({ line, size, weight }) => wideOf(line, theme.font, weight) * size));
    const x = lines.some(({ line }) => isFromRight(line)) ? edge + said.wide - longest : edge;
    return { drawn: drawn.join(""), foot, room: { x, y: y - said.by, wide: longest, high } };
}

/** `text` on up to so many lines, none where there is no text. What is too much is left out, and one can see that. */
function linesOf(text: string, size: number, wide: number, most: number, font?: string): string[] {
    if (!text.trim()) return [];
    const lines = wrapped(text.trim(), size, wide, font);
    if (lines.length <= most) return lines;
    return lines.slice(0, most).map((line, nth) => (nth === most - 1 ? `${line.replace(/[\s.,:;]+$/, "")}…` : line));
}
