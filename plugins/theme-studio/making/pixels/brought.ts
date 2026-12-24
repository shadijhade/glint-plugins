// A picture as a small drawing in cells: as large as the pad is, and in a few of its own colors.

import { distance, hexOf } from "../color.ts";
import { mainColors, type Pixels } from "../photo.ts";
import { type Pad, padOf } from "./pad.ts";

/** In how many of its colors a picture is drawn at the most. */
const COLORS = 12;

/** How much of a cell has to be in the picture for the cell to be painted. */
const HALF = 0.5;

/** A part of a picture, in pixels. */
interface Part {
    left: number;
    top: number;
    wide: number;
    high: number;
}

/** Where something is to be seen in the picture. */
function partSeen({ data, width, height }: Pixels): Part | undefined {
    let [left, top, right, foot] = [width, height, -1, -1];
    for (let at = 0; at < width * height; at += 1) {
        if (data[at * 4 + 3] < 128) continue;
        const [x, y] = [at % width, Math.floor(at / width)];
        [left, top, right, foot] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(foot, y)];
    }
    return right < 0 ? undefined : { left, top, wide: right + 1 - left, high: foot + 1 - top };
}

/** The color that a part of the picture has all in all, and how much of the part is seen. */
function colorOfPart({ data, width, height }: Pixels, { left, top, wide, high }: Part): [color: string, seen: number] {
    const [sums, all] = [[0, 0, 0], wide * high];
    let seen = 0;
    for (let y = Math.max(0, Math.floor(top)); y < Math.min(height, top + high); y += 1) {
        const down = Math.min(y + 1, top + high) - Math.max(y, top);
        for (let x = Math.max(0, Math.floor(left)); x < Math.min(width, left + wide); x += 1) {
            const at = (y * width + x) * 4;
            const much = (down * (Math.min(x + 1, left + wide) - Math.max(x, left)) * data[at + 3]) / 255;
            sums.forEach((_, part) => (sums[part] += (data[at + part] / 255) * much));
            seen += much;
        }
    }
    return [hexOf(sums.map((sum) => sum / (seen || 1)) as [number, number, number]), seen / all];
}

/**
 * What is seen in `picture` on a pad of `size` cells to a side: all of it, in the middle. Where it isn't as wide as it is
 * high, there are cells with nothing on them. There is no pad for a picture in which nothing is seen.
 */
export function padFrom(picture: Pixels, size: number): Pad | undefined {
    const part = partSeen(picture);
    if (!part) return undefined;
    const colors = mainColors(picture, COLORS).map(({ color }) => color);
    const cell = Math.max(part.wide, part.high) / size;
    const [left, top] = [part.left - (size * cell - part.wide) / 2, part.top - (size * cell - part.high) / 2];
    const parts = Array.from({ length: size * size }, (_, at) =>
        colorOfPart(picture, {
            left: left + (at % size) * cell,
            top: top + Math.floor(at / size) * cell,
            wide: cell,
            high: cell,
        }),
    );
    // No cell is half full in a picture of thin lines.
    const least = Math.min(HALF, Math.max(...parts.map(([, seen]) => seen)) / 2);
    return padOf(size, (x, y) => {
        const [color, seen] = parts[y * size + x];
        if (seen < least) return undefined;
        const far = colors.map((other) => distance(color, other));
        return colors[far.indexOf(Math.min(...far))];
    });
}
