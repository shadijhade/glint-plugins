// The wheel that the handles are on. All of it is equally light: the colors go round it, and they get stronger outwards.
// Its edge is the strongest that a screen has there, so there is no hole in it.

import { colorOf, type Lch, rgbOf, strongest, turned } from "./color.ts";
import { strengthOf, withStrength } from "./harmony.ts";

/** So many places are reckoned round the wheel, and so many outwards from its middle. The rest is between them. */
const ROUND = 360;
const OUT = 24;

/** The colors of so many lights are kept. */
const KEPT = 8;

/** The red, green and blue at each place that is reckoned, by how light the wheel is. */
const reckoned = new Map<number, Uint8Array>();

/** The wheel in colors of the light `l`, as a picture of `size` by `size` pixels that is see-through around it. */
export function drawnWheel(
    size: number,
    l: number,
): { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number } {
    const colors = colorsAt(l);
    const data = new Uint8ClampedArray(size * size * 4);
    const radius = size / 2;
    for (let y = 0; y < size; y += 1) {
        const up = radius - y - 0.5;
        for (let x = 0; x < size; x += 1) {
            const right = x + 0.5 - radius;
            const far = Math.sqrt(right * right + up * up);
            const cover = radius - far + 0.5;
            if (cover <= 0) continue;
            const turn = Math.atan2(up, right) / (2 * Math.PI);
            paint(data, (y * size + x) * 4, colors, turn < 0 ? turn + 1 : turn, Math.min(1, far / radius));
            data[(y * size + x) * 4 + 3] = cover * 255;
        }
    }
    return { data, width: size, height: size };
}

/** Puts into `data` what is at a place on the wheel, so far round it and so far out from its middle, both from 0 to 1. */
function paint(data: Uint8ClampedArray, to: number, colors: Uint8Array, turn: number, out: number) {
    const [round, ring] = [turn * ROUND, ringAt(out)];
    const [before, inside] = [Math.min(ROUND - 1, Math.floor(round)), Math.min(OUT - 1, Math.floor(ring))];
    const [on, further] = [round - before, ring - inside];
    const at = (before * (OUT + 1) + inside) * 3;
    const next = at + (OUT + 1) * 3;
    for (let part = 0; part < 3; part += 1) {
        const here = colors[at + part] * (1 - further) + colors[at + part + 3] * further;
        const there = colors[next + part] * (1 - further) + colors[next + part + 3] * further;
        data[to + part] = here * (1 - on) + there * on;
    }
}

/** The rings are closer together at the edge, where one part of a color comes to its end and changes the fastest. */
const ringAt = (out: number): number => (1 - Math.sqrt(1 - out)) * OUT;
const outOf = (ring: number): number => 1 - (1 - ring / OUT) ** 2;

/** The colors of the light `l`: ring by ring from the middle outwards, one place after another round the wheel. */
function colorsAt(l: number): Uint8Array {
    const known = reckoned.get(l);
    if (known) return known;
    const colors = new Uint8Array((ROUND + 1) * (OUT + 1) * 3);
    for (let round = 0; round <= ROUND; round += 1) {
        const h = (round * 360) / ROUND;
        const most = strongest(l, h);
        for (let ring = 0; ring <= OUT; ring += 1) {
            const color = rgbOf(colorOf({ l, c: most * outOf(ring), h })).map((part) => Math.round(part * 255));
            colors.set(color, (round * (OUT + 1) + ring) * 3);
        }
    }
    reckoned.set(l, colors);
    const [oldest] = reckoned.keys();
    if (reckoned.size > KEPT) reckoned.delete(oldest);
    return colors;
}

/** Where a color is on the wheel, as a part of the picture's width and height. */
export function placeOf(color: Lch): { across: number; down: number } {
    const [out, turn] = [strengthOf(color) / 2, (color.h * Math.PI) / 180];
    return { across: 0.5 + out * Math.cos(turn), down: 0.5 - out * Math.sin(turn) };
}

/** The color at a place on a wheel of the light `l`. For a place outside of the wheel it is the nearest on its edge. */
export function colorAt(across: number, down: number, l: number): Lch {
    const [right, up] = [across * 2 - 1, 1 - down * 2];
    const h = turned((Math.atan2(up, right) * 180) / Math.PI);
    return withStrength(l, h, Math.min(1, Math.hypot(right, up)));
}
