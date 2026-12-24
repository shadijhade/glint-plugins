// Soft chance: numbers that go up and down as hills do, and don't jump. All drawings of a landscape begin with them.

import type { Dice } from "../chance.ts";

/** How high the land is at a place: around 0, and seldom past 1 or -1. */
export type Field = (x: number, y: number) => number;

const eased = (part: number): number => part * part * part * (part * (part * 6 - 15) + 10);
const mixed = (from: number, to: number, far: number): number => from + (to - from) * far;

/** After so many steps a field begins anew, unless it is told otherwise. */
const FAR = 64;

/** Land with about one hill or valley in each step. After `across` and `down` steps it begins anew, without a seam. */
export function field(throws: Dice, across = FAR, down = FAR): Field {
    const slopes = Float64Array.from({ length: across * down * 2 });
    for (let at = 0; at < slopes.length; at += 2) {
        const way = throws.next() * 2 * Math.PI;
        slopes[at] = Math.cos(way);
        slopes[at + 1] = Math.sin(way);
    }
    const slope = (column: number, row: number, x: number, y: number) => {
        const at = (inRound(row, down) * across + inRound(column, across)) * 2;
        return slopes[at] * x + slopes[at + 1] * y;
    };
    return (x, y) => {
        const [column, row] = [Math.floor(x), Math.floor(y)];
        const [right, below] = [x - column, y - row];
        const far = eased(right);
        const over = mixed(slope(column, row, right, below), slope(column + 1, row, right - 1, below), far);
        const under = mixed(
            slope(column, row + 1, right, below - 1),
            slope(column + 1, row + 1, right - 1, below - 1),
            far,
        );
        return mixed(over, under, eased(below)) * 1.5;
    };
}

/** `field` in so many `layers`. The hills of each are half as wide as those of the last one, and `rough` as high. */
export function rough(field: Field, layers: number, rough: number): Field {
    let all = 0;
    for (let layer = 0, much = 1; layer < layers; layer += 1, much *= rough) all += much;
    return (x, y) => {
        let [sum, much, times] = [0, 1, 1];
        for (let layer = 0; layer < layers; layer += 1) {
            sum += field(x * times, y * times) * much;
            much *= rough;
            times *= 2;
        }
        return sum / all;
    };
}

/** `value` in a round that is so `long`: from 0 up to it. */
export const inRound = (value: number, long: number): number => ((value % long) + long) % long;

/** `value`, and no less than `least` and no more than `most`. */
export const within = (value: number, least = 0, most = 1): number => Math.min(most, Math.max(least, value));

/** How far `value` is on the way from `from` to `to`, with a soft start and a soft end: 0 before it and 1 after it. */
export function along(value: number, from: number, to: number): number {
    const far = within((value - from) / (to - from));
    return far * far * (3 - 2 * far);
}
