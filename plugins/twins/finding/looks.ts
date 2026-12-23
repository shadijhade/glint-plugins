// What a picture looks like, in a few bytes. Those of pictures that look alike are nearly the same, whatever their size,
// their format and their quality are.

import type { Pixels } from "glint";

/** Pictures are looked at when they are as small as this, whatever their shape is. */
export const SIDE = 64;

/** How alike pictures are, in percent, of which one nearly always is the other in another size, format or quality. */
export const SAME = 95;

/** How many waves of light and shade are looked at across the picture, and as many down it. */
const WAVES = 16;

/** Into how many parts it is divided for its colors, across and down. */
const PARTS = 4;

/** How much each color adds to the light that people see. */
const LIGHT = [0.299, 0.587, 0.114];

/** How strong a wave has to be. A weaker one changes the light by less than a quarter of a step, of which there are 255. */
const FAINT = 256;

/** What a picture looks like. */
export interface Look {
    /** A bit for each wave, 32 in each number: whether it is there. One the other way round isn't. */
    waves: Uint32Array;
    /** How many of the waves are there. */
    count: number;
    /** The red, green and blue of its parts, from 0 to 255. */
    colors: Uint8Array;
}

/** How each wave goes from one side to the other. */
const COURSES = Array.from({ length: WAVES }, (_, wave) =>
    Float64Array.from({ length: SIDE }, (_, at) => Math.cos(((2 * at + 1) * wave * Math.PI) / (2 * SIDE))),
);

export function lookOf({ data }: Pixels): Look {
    const light = new Float64Array(SIDE * SIDE);
    const sums = new Float64Array(PARTS * PARTS * LIGHT.length);
    const part = SIDE / PARTS;
    for (let at = 0; at < light.length; at += 1) {
        const across = Math.floor((at % SIDE) / part);
        const down = Math.floor(at / SIDE / part);
        const solid = data[4 * at + 3] / 255;
        for (const [color, share] of LIGHT.entries()) {
            // Where it is see-through, it is looked at on white.
            const value = 255 + (data[4 * at + color] - 255) * solid;
            light[at] += share * value;
            sums[(down * PARTS + across) * LIGHT.length + color] += value;
        }
    }
    const colors = Uint8Array.from(sums, (sum) => Math.round(sum / part ** 2));
    return { ...wavesOf(light), colors };
}

/** Which waves are there in this `light`. */
function wavesOf(light: Float64Array): Pick<Look, "waves" | "count"> {
    const strengths = along(along(light));
    const waves = new Uint32Array(strengths.length / 32);
    // The first one is how light all of it is, which the colors say too.
    for (let at = 1; at < strengths.length; at += 1) {
        if (strengths[at] > FAINT) waves[at >> 5] |= 1 << (at & 31);
    }
    return counted(waves);
}

function counted(waves: Uint32Array): Pick<Look, "waves" | "count"> {
    return { waves, count: waves.reduce((sum, bits) => sum + bitsIn(bits), 0) };
}

/** A look as a text, to keep it. */
export function written({ waves, colors }: Look): string {
    return btoa(String.fromCharCode(...new Uint8Array(waves.buffer), ...colors));
}

/** The look that was `written` as this text. */
export function read(text: string): Look {
    const bytes = Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));
    const waves = new Uint32Array(bytes.buffer, 0, (WAVES * WAVES) / 32);
    return { ...counted(waves), colors: bytes.subarray(waves.byteLength) };
}

/** How strong each wave is in each row of `values`. The rows are the columns of what comes back. */
function along(values: Float64Array): Float64Array {
    const rows = values.length / SIDE;
    const strengths = new Float64Array(WAVES * rows);
    for (const [wave, course] of COURSES.entries()) {
        for (let row = 0; row < rows; row += 1) {
            let strength = 0;
            for (let at = 0; at < SIDE; at += 1) strength += values[row * SIDE + at] * course[at];
            strengths[wave * rows + row] = strength;
        }
    }
    return strengths;
}

/**
 * How alike two pictures are, from 0 to 100. The same photo in another size or quality nearly always has {@link SAME},
 * the next one of a burst mostly from 60 to that, and another photo less than 55. It is 0 when it is less than `least`.
 */
export function likeness(one: Look, other: Look, least = 0): number {
    const all = one.count + other.count;
    const most = (all * (100 - least)) / 100;
    let apart = 0;
    for (let at = 0; at < one.waves.length; at += 1) {
        apart += bitsIn(one.waves[at] ^ other.waves[at]);
        // Nearly all pictures have nothing in common, and that is clear after some of the waves.
        if (apart > most) return 0;
    }
    const like = 100 - Math.max(all && (100 * apart) / all, colorsApart(one, other));
    return like < least ? 0 : like;
}

/** How far their colors are apart on average, from 0 to 255. */
function colorsApart(one: Look, other: Look): number {
    const sum = one.colors.reduce((sum, color, at) => sum + Math.abs(color - other.colors[at]), 0);
    return sum / one.colors.length;
}

/** How many of the 32 `bits` are set: they are added up in pairs, in fours, and in bytes. */
function bitsIn(bits: number): number {
    bits -= (bits >>> 1) & 0x55555555;
    bits = (bits & 0x33333333) + ((bits >>> 2) & 0x33333333);
    return Math.imul((bits + (bits >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}
