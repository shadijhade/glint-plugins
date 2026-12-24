// Gives the pixels of a picture their colors: the mean of what is seen at the samples of each.

import type { Pixels } from "glint";
import type { Floats } from "../model/model.ts";
import { SHOWN, STEPS } from "./light.ts";
import type { Seen } from "./seen.ts";
import type { Shades } from "./shader.ts";

/** What is seen in a picture. */
export interface Layers {
    readonly solid: Seen;
    /** The nearest of what lets something through, in front of that. */
    readonly clear?: Seen;
    /** How much light gets to each pixel, from 0 to 1. */
    readonly light: Floats;
}

/** Paints a picture that has so many `samples` for each pixel across, and as many down. */
export function paint({ solid, clear, light }: Layers, shader: Shades, samples: number): Pixels {
    const [width, height] = [solid.width / samples, solid.height / samples];
    const data = new Uint8ClampedArray(width * height * 4);
    const pixel = new Pixel(shader, samples);
    for (let y = 0, at = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1, at += 1) {
            pixel.look(solid, x, y);
            if (clear) pixel.lookThrough(clear, x, y);
            pixel.write(data, light, at);
        }
    }
    return { data, width, height };
}

/** The pixel that is painted now. */
class Pixel {
    /** Three brightnesses, as far as it is solid, and how solid it is. */
    readonly #color = new Float64Array(4);
    readonly #shader: Shades;
    readonly #samples: number;

    constructor(shader: Shades, samples: number) {
        this.#shader = shader;
        this.#samples = samples;
    }

    /**
     * Takes the mean of the samples of the pixel at `x` and `y`. A triangle is looked at once, where the first sample
     * meets it, and counts for as many as it has.
     */
    look({ triangles, width }: Seen, x: number, y: number, isClear = false): void {
        const samples = this.#samples;
        const color = this.#color;
        color[0] = color[1] = color[2] = color[3] = 0;
        let last = 0;
        let count = 0;
        for (let row = y * samples; row < (y + 1) * samples; row += 1) {
            for (let column = x * samples; column < (x + 1) * samples; column += 1) {
                const number = triangles[row * width + column];
                if (number !== last) {
                    if (last !== 0) this.#add(count, isClear);
                    if (number !== 0) this.#shader.shade(number - 1, column, row);
                    last = number;
                    count = 0;
                }
                count += 1;
            }
        }
        if (last !== 0) this.#add(count, isClear);
    }

    /** Adds the color that the shader has found last, for so many samples. */
    #add(count: number, isClear: boolean): void {
        const found = this.#shader.color;
        const color = this.#color;
        const share = ((isClear ? found[3] : 1) * count) / (this.#samples * this.#samples);
        for (let part = 0; part < 3; part += 1) color[part] += found[part] * share;
        color[3] += share;
    }

    /** Lays what lets something through over what there is. */
    lookThrough(clear: Seen, x: number, y: number): void {
        const color = this.#color;
        const [red, green, blue, solid] = color;
        this.look(clear, x, y, true);
        const through = 1 - color[3];
        color[0] += red * through;
        color[1] += green * through;
        color[2] += blue * through;
        color[3] += solid * through;
    }

    /** Writes the pixel with this number into a picture, in the `light` that gets there. */
    write(data: Uint8ClampedArray, light: Floats, number: number): void {
        const color = this.#color;
        if (color[3] === 0) return;
        const scale = ((0.25 + 0.75 * light[number]) * STEPS) / color[3];
        const most = SHOWN.length - 1;
        for (let part = 0; part < 3; part += 1) {
            data[number * 4 + part] = SHOWN[Math.min(most, Math.trunc(color[part] * scale))];
        }
        data[number * 4 + 3] = Math.round(color[3] * 255);
    }
}
