// The picture of a pad that a person draws on: its cells large, with a fine grid, and quiet lines where the mirror is.

import { isDark, middle, mixed, rgbOf } from "../color.ts";
import { type Ink, inkAt, type Pad } from "./pad.ts";
import type { Mirror } from "./tools.ts";

/** The grounds of the checkers that say that nothing is there. */
const CHECKERS = { dark: ["#34343a", "#3d3d44"], light: ["#f3f3f6", "#e4e4ea"] } as const;

/** Cells of fewer pixels have no grid, as it would be all that is seen. */
const LEAST_FOR_GRID = 7;

/** A color as it is, under a line of the grid, and under one of the mirror. Each has red, green and blue. */
type Shades = Record<"plain" | "grid" | "mirror", number[]>;

function shadesOf(color: string): Shades {
    const line = isDark(color) ? "#ffffff" : "#000000";
    const bytes = (color: string) => rgbOf(color).map((part) => Math.round(part * 255));
    return { plain: bytes(color), grid: bytes(mixed(color, line, 0.09)), mirror: bytes(mixed(color, line, 0.4)) };
}

/** The pixels that the lines of a mirror go through. */
function* linesOf(mirror: Mirror, side: number): Generator<[x: number, y: number]> {
    if (mirror === "none") return;
    const halves = [Math.floor((side - 1) / 2), Math.ceil((side - 1) / 2)];
    for (let at = 0; at < side; at += 1) {
        for (const half of halves) yield [half, at];
        if (mirror === "sideways") continue;
        for (const half of halves) yield [at, half];
        if (mirror !== "eight") continue;
        for (const x of [at - 1, at, at + 1].filter((x) => x >= 0 && x < side)) {
            yield [x, at];
            yield [side - 1 - x, at];
        }
    }
}

/** What there is to say about the picture of a pad: how many pixels stay free on the right of it, too. */
interface Look {
    isDark: boolean;
    mirror: Mirror;
    free?: number;
}

/** The pad to draw on, `side` pixels wide and high. `colors` says how an ink is seen in the window. */
export function pictureOf(
    pad: Pad,
    side: number,
    colors: (ink: Ink) => string,
    { isDark, mirror, free = 0 }: Look,
): { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number } {
    const width = side + free;
    const data = new Uint8ClampedArray(width * side * 4);
    const known = new Map<string, Shades>();
    const ground = CHECKERS[isDark ? "dark" : "light"];
    const cells = Array.from({ length: pad.size * pad.size }, (_, at) => {
        const [x, y] = [at % pad.size, Math.floor(at / pad.size)];
        const ink = inkAt(pad, x, y);
        const color = ink ? middle(colors(ink)) : ground[(x + y) % 2];
        const shades = known.get(color) ?? shadesOf(color);
        known.set(color, shades);
        return shades;
    });
    const cellOf = Array.from({ length: side }, (_, at) => Math.floor(((at + 0.5) * pad.size) / side));
    const isEdge = cellOf.map((cell, at) => at > 0 && cellOf[at - 1] !== cell);
    const hasGrid = side >= pad.size * LEAST_FOR_GRID;
    const paint = (x: number, y: number, as: keyof Shades) => {
        const [red, green, blue] = cells[cellOf[y] * pad.size + cellOf[x]][as];
        const at = (y * width + x) * 4;
        data[at] = red;
        data[at + 1] = green;
        data[at + 2] = blue;
        data[at + 3] = 255;
    };
    for (let y = 0; y < side; y += 1) {
        const isAsAbove = y > 0 && !isEdge[y] && !(hasGrid && isEdge[y - 1]);
        if (isAsAbove) data.copyWithin(y * width * 4, (y - 1) * width * 4, y * width * 4);
        else for (let x = 0; x < side; x += 1) paint(x, y, hasGrid && (isEdge[x] || isEdge[y]) ? "grid" : "plain");
    }
    for (const [x, y] of linesOf(mirror, side)) paint(x, y, "mirror");
    return { data, width, height: side };
}
