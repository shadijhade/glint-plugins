// Marks on a picture of a model: lines along edges, and rings around what is too small to be seen.

import type { Pixels } from "glint";
import type { Floats, Vector } from "../model/model.ts";
import { project, type Camera } from "./camera.ts";
import type { Seen } from "./seen.ts";

/** What is marked in one color. */
export interface Mark {
    /** Red, green and blue from 0 to 1, as a screen shows them. */
    readonly color: Vector;
    /** Where edges begin and end: six numbers for each. */
    readonly edges: Floats;
    /** The middles of places, and how far each reaches: four numbers for each. */
    readonly places?: Floats;
}

/** How wide a line is, how much of it is seen through what is in front of it, and how large a ring is at least. */
const [WIDE, HIDDEN, RING] = [0.0032, 0.35, 0.02];

/** How much nearer something is that hides a line. A line on a surface is as near as that. */
const NEARER = 1.006;

/** Draws `marks` over the picture, in which `seen` is what has been seen, with so many `samples` for each pixel. */
export function drawMarks(picture: Pixels, marks: readonly Mark[], camera: Camera, seen: Seen, samples: number): void {
    const { width, height } = picture;
    const size = Math.min(width, height);
    for (const { color, edges, places } of marks) {
        const layer = new Layer(width, height, seen, samples, Math.max(size * WIDE, 0.8));
        const ends = project(edges, camera);
        for (let at = 0; at < ends.length; at += 6) {
            layer.line(ends[at], ends[at + 1], ends[at + 2], ends[at + 3], ends[at + 4], ends[at + 5]);
        }
        if (places) ringsAround(places, camera, size, samples, layer);
        layer.lay(picture.data, color);
    }
}

/** Rings the `places` that are smaller in the picture than a ring is. */
function ringsAround(places: Floats, camera: Camera, size: number, samples: number, layer: Layer): void {
    const count = places.length / 4;
    const middles = project(
        Float32Array.from({ length: count * 3 }, (_, at) => places[Math.trunc(at / 3) * 4 + (at % 3)]),
        camera,
    );
    // The rows of a camera are in radiuses of the model.
    const perUnit = camera.focus * Math.hypot(camera.right[0], camera.right[1], camera.right[2]);
    for (let number = 0; number < count; number += 1) {
        const [x, y, near] = middles.subarray(number * 3, number * 3 + 3);
        const far = (places[number * 4 + 3] * perUnit * near) / samples;
        if (far < size * RING) layer.ring(x, y, near, size * RING);
    }
}

/** How strongly each pixel is marked, from 0 to 1. Where lines meet, the stronger one counts, so nothing adds up. */
class Layer {
    readonly #width: number;
    readonly #height: number;
    readonly #seen: Seen;
    readonly #samples: number;
    readonly #wide: number;
    readonly #strength: Floats;

    constructor(width: number, height: number, seen: Seen, samples: number, wide: number) {
        this.#width = width;
        this.#height = height;
        this.#seen = seen;
        this.#samples = samples;
        this.#wide = wide;
        this.#strength = new Float32Array(width * height);
    }

    /** A line between two places that are given in samples, with how near they are. */
    line(fromX: number, fromY: number, fromNear: number, toX: number, toY: number, toNear: number): void {
        const samples = this.#samples;
        const [x, y] = [fromX / samples, fromY / samples];
        const [across, down, nearer] = [toX / samples - x, toY / samples - y, toNear - fromNear];
        const isFlat = Math.abs(across) > Math.abs(down);
        const far = Math.max(Math.abs(across), Math.abs(down));
        const steps = Math.ceil(far);
        // One that goes up at an angle has more pixels above each other than a flat one that is as wide.
        const reach = (this.#wide / 2) * (far === 0 ? 1 : Math.hypot(across, down) / far);
        for (let step = 0; step <= steps; step += 1) {
            const part = steps === 0 ? 0 : step / steps;
            this.#dot(x + across * part, y + down * part, fromNear + nearer * part, isFlat, reach);
        }
    }

    ring(x: number, y: number, near: number, radius: number): void {
        const steps = Math.ceil(radius * 8);
        const [middleX, middleY] = [x / this.#samples, y / this.#samples];
        for (let step = 0; step < steps; step += 1) {
            const angle = (step / steps) * 2 * Math.PI;
            const [toX, toY] = [Math.cos(angle), Math.sin(angle)];
            this.#dot(
                middleX + toX * radius,
                middleY + toY * radius,
                near,
                Math.abs(toY) > Math.abs(toX),
                this.#wide / 2,
            );
        }
    }

    /** Marks the pixels of a line at a place of it: those above and below when it is flat, else those beside it. */
    #dot(x: number, y: number, near: number, isFlat: boolean, reach: number): void {
        const middle = isFlat ? y : x;
        const along = Math.floor(isFlat ? x : y);
        for (let at = Math.floor(middle - reach); at <= Math.floor(middle + reach); at += 1) {
            const cover = Math.min(reach + 0.5 - Math.abs(at + 0.5 - middle), 1);
            if (cover > 0) this.#mark(isFlat ? along : at, isFlat ? at : along, near, cover);
        }
    }

    #mark(x: number, y: number, near: number, cover: number): void {
        if (x < 0 || y < 0 || x >= this.#width || y >= this.#height) return;
        const samples = this.#samples;
        const isHidden = this.#seen.depths[y * samples * this.#seen.width + x * samples] > near * NEARER;
        const strength = isHidden ? cover * HIDDEN : cover;
        const at = y * this.#width + x;
        if (strength > this.#strength[at]) this.#strength[at] = strength;
    }

    /** Lays the marks over the pixels in `data`. */
    lay(data: Pixels["data"], [red, green, blue]: Vector): void {
        for (let at = 0; at < this.#strength.length; at += 1) {
            const strength = this.#strength[at];
            if (strength === 0) continue;
            const behind = (data[at * 4 + 3] / 255) * (1 - strength);
            const solid = strength + behind;
            data[at * 4] = (red * 255 * strength + data[at * 4] * behind) / solid;
            data[at * 4 + 1] = (green * 255 * strength + data[at * 4 + 1] * behind) / solid;
            data[at * 4 + 2] = (blue * 255 * strength + data[at * 4 + 2] * behind) / solid;
            data[at * 4 + 3] = solid * 255;
        }
    }
}
