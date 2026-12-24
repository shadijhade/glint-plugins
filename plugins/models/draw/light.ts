// The light that a model is seen in. It comes from over the viewer's left shoulder and goes with them, with a softer
// one from the sky.

import type { Vector } from "../model/model.ts";

/** Where the light comes from: right, up, and towards the viewer. */
export const KEY = unit([-0.42, 0.62, 0.66]);
/** How far away the lamp is, in radiuses of the model. */
export const FAR = 3.2;
/** A weak light from the other side, so that no side is flat. */
export const FILL = unit([0.8, 0.05, 0.45]);

function unit([x, y, z]: Vector): Vector {
    const size = Math.hypot(x, y, z);
    return [x / size, y / size, z / size];
}

/** How bright each of the 256 steps of a screen's color is, from 0 to 1. */
export const BRIGHT = Float32Array.from({ length: 256 }, (_, step) => brightness(step / 255));

/** How bright a color is that a screen shows as so much, from 0 to 1. */
export function brightness(shown: number): number {
    return shown <= 0.04045 ? shown / 12.92 : ((shown + 0.055) / 1.055) ** 2.4;
}

/** What a screen shows for a brightness from 0 to 1: the other way around. */
export function shownAs(bright: number): number {
    return bright <= 0.0031308 ? bright * 12.92 : 1.055 * bright ** (1 / 2.4) - 0.055;
}

/** How many steps of brightness there are in `SHOWN` from black to white. It goes on for as many. */
export const STEPS = 4096;

/** From this brightness on, more light makes it less and less brighter, so that no place burns out. */
const SOFT = 0.7;

/** What a screen shows for each step of brightness, from 0 to 255. */
export const SHOWN = Uint8Array.from({ length: STEPS * 2 }, (_, step) => {
    const over = step / STEPS - SOFT;
    const bright = over < 0 ? step / STEPS : 1 - (1 - SOFT) * Math.exp(-over / (1 - SOFT));
    return Math.round(shownAs(bright) * 255);
});
