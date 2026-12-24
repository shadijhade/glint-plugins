// What is seen at each place of a picture: the triangle that is nearest there, found with a depth buffer.

import type { Floats, Numbers } from "../model/model.ts";

/** What is seen in a picture, or in more places than it has pixels. */
export interface Seen {
    readonly width: number;
    readonly height: number;
    /** The number of the triangle that is seen, and 1. 0 is nothing. */
    readonly triangles: Numbers;
    /** One by how far that is from the camera. */
    readonly depths: Floats;
}

/** Which triangles are looked at when it isn't all of them. */
export interface Choice {
    readonly numbers: Numbers;
    /** Whether a triangle is there at a sample, for one whose picture has holes. */
    readonly isThere?: (number: number, x: number, y: number) => boolean;
}

export const nothingSeen = (width: number, height: number): Seen => ({
    width,
    height,
    triangles: new Uint32Array(width * height),
    depths: new Float32Array(width * height),
});

/**
 * Finds where the `triangles` are seen, whose points are at these `places`. An edge is calculated from the same end for
 * the triangles on both its sides, so there is no gap between them.
 */
export function look(seen: Seen, places: Floats, triangles: Numbers, choice?: Choice): void {
    const { width, height, depths } = seen;
    const numbers = seen.triangles;
    const { numbers: chosen, isThere } = choice ?? {};
    const count = chosen ? chosen.length : triangles.length / 3;
    for (let turn = 0; turn < count; turn += 1) {
        const number = chosen ? chosen[turn] : turn;
        let a = triangles[number * 3] * 3;
        let b = triangles[number * 3 + 1] * 3;
        let c = triangles[number * 3 + 2] * 3;
        const first = Math.max(Math.ceil(Math.min(places[a + 1], places[b + 1], places[c + 1]) - 0.5), 0);
        const last = Math.min(Math.floor(Math.max(places[a + 1], places[b + 1], places[c + 1]) - 0.5), height - 1);
        if (first > last) continue;
        const left = Math.min(places[a], places[b], places[c]) - 0.5;
        const right = Math.max(places[a], places[b], places[c]) - 0.5;
        if (Math.ceil(left) > Math.floor(right) || right < 0 || left > width - 1) continue;
        // From the top down, and from the left where two are at the same height.
        if (isBelow(places, a, b)) [a, b] = [b, a];
        if (isBelow(places, b, c)) [b, c] = [c, b];
        if (isBelow(places, a, b)) [a, b] = [b, a];
        const topX = places[a];
        const topY = places[a + 1];
        const midX = places[b];
        const midY = places[b + 1];
        const endX = places[c];
        const endY = places[c + 1];
        const area = (midX - topX) * (endY - topY) - (endX - topX) * (midY - topY);
        if (area === 0) continue;
        const depth = places[a + 2];
        const toMid = places[b + 2] - depth;
        const toEnd = places[c + 2] - depth;
        const across = (toMid * (endY - topY) - toEnd * (midY - topY)) / area;
        const down = (toEnd * (midX - topX) - toMid * (endX - topX)) / area;
        const long = (endX - topX) / (endY - topY);
        const upper = midY > topY ? (midX - topX) / (midY - topY) : 0;
        const lower = endY > midY ? (endX - midX) / (endY - midY) : 0;
        for (let row = first; row <= last; row += 1) {
            const y = row + 0.5;
            const one = topX + (y - topY) * long;
            const other = y < midY ? topX + (y - topY) * upper : midX + (y - midY) * lower;
            const from = Math.max(Math.ceil((one < other ? one : other) - 0.5), 0);
            const to = Math.min(Math.floor((one < other ? other : one) - 0.5), width - 1);
            const begin = depth + (y - topY) * down + (0.5 - topX) * across;
            const line = row * width;
            for (let x = from; x <= to; x += 1) {
                const there = begin + x * across;
                if (there > depths[line + x] && (isThere === undefined || isThere(number, x, row))) {
                    depths[line + x] = there;
                    numbers[line + x] = number + 1;
                }
            }
        }
    }
}

/** Whether a point is further down in a picture than another one, or to the right of it at the same height. */
function isBelow(places: Floats, one: number, other: number): boolean {
    const down = places[one + 1] - places[other + 1];
    return down > 0 || (down === 0 && places[one] > places[other]);
}

/** How much nearer something is that hides what is behind it, as one by how far it is away. */
const NEARER = 0.002;

/** Fills gaps of up to `wide` samples between the points of a cloud, through which one sees what is behind them. */
export function closeGaps({ width, height, depths, triangles }: Seen, wide: number): void {
    const [before, numbers] = [depths.slice(), triangles.slice()];
    const fill = (at: number, one: number, other: number): boolean => {
        const enough = depths[at] + NEARER;
        if (before[one] < enough || before[other] < enough) return false;
        const nearer = before[one] > before[other] ? one : other;
        depths[at] = before[nearer];
        triangles[at] = numbers[nearer];
        return true;
    };
    for (let y = wide; y < height - wide; y += 1) {
        for (let at = y * width + wide; at < (y + 1) * width - wide; at += 1) {
            if (!fill(at, at - wide, at + wide)) fill(at, at - wide * width, at + wide * width);
        }
    }
}

/** Finds where the points of a cloud are seen, each of them a square of `size` samples. */
export function lookAtPoints(seen: Seen, places: Floats, size: number, step: number): void {
    const { width, height, depths, triangles } = seen;
    for (let at = 0; at < places.length; at += 3 * step) {
        const depth = places[at + 2];
        const left = Math.round(places[at] - size / 2);
        const top = Math.round(places[at + 1] - size / 2);
        if (left < 0 || top < 0 || left + size > width || top + size > height) continue;
        for (let row = top * width; row < (top + size) * width; row += width) {
            for (let place = row + left; place < row + left + size; place += 1) {
                if (depth <= depths[place]) continue;
                depths[place] = depth;
                triangles[place] = at / 3 + 1;
            }
        }
    }
}
