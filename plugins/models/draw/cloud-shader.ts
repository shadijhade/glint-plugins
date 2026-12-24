// Says what color a point of a cloud has: its own, or one by how high it is.

import type { Model, Vector } from "../model/model.ts";
import { BRIGHT, brightness } from "./light.ts";
import type { Shades } from "./shader.ts";

/** The colors from the lowest point up to the highest. */
const HEIGHTS: readonly Vector[] = [
    [0.21, 0.35, 0.58],
    [0.27, 0.62, 0.65],
    [0.62, 0.78, 0.5],
    [0.95, 0.77, 0.42],
    [0.9, 0.42, 0.35],
];

/** The same in 256 steps, as brightnesses. */
const RAMP = Float32Array.from({ length: 256 * 3 }, (_, at) => {
    const place = (Math.floor(at / 3) / 255) * (HEIGHTS.length - 1);
    const from = Math.min(Math.floor(place), HEIGHTS.length - 2);
    const [low, high] = [HEIGHTS[from][at % 3], HEIGHTS[from + 1][at % 3]];
    return brightness(low + (high - low) * (place - from));
});

export class CloudShader implements Shades {
    readonly color = Float64Array.of(0, 0, 0, 1);
    readonly #model: Model;
    /** Which coordinate says how high a point is, where they begin, and how many steps there are for each unit. */
    readonly #axis: number;
    readonly #low: number;
    readonly #steps: number;

    constructor(model: Model, axis: number, low: number, high: number) {
        this.#model = model;
        this.#axis = axis;
        this.#low = low;
        this.#steps = 255 / (high - low || 1);
    }

    shade(number: number): void {
        const { points, corners } = this.#model;
        const color = this.color;
        const own = corners.colors?.[number] ?? 0;
        const step = Math.trunc((points[number * 3 + this.#axis] - this.#low) * this.#steps) * 3;
        for (let part = 0; part < 3; part += 1) {
            color[part] = own === 0 ? RAMP[step + part] : BRIGHT[(own >> (part * 8)) & 255];
        }
    }
}
