// Colors as four bytes in one number: red in the lowest eight bits, then green, blue, and how solid it is.

import type { Material, Numbers } from "./model.ts";

/** What is black and lets everything through. It has a little red, which nobody sees, as it can't be 0. */
const CLEAR = 1;

/** The color of these four, each from 0 to 255. It is never 0, so that this can say that there is none. */
export const packedColor = (red: number, green: number, blue: number, solid = 255): number =>
    (red | (green << 8) | (blue << 16) | (solid << 24)) >>> 0 || CLEAR;

/** The color of these four, each from 0 to 1. */
export const colorOf = (red: number, green: number, blue: number, solid = 1): number =>
    packedColor(eight(red), eight(green), eight(blue), eight(solid));

export const colorOfMaterial = ({ color: [red, green, blue], solid }: Material): number =>
    colorOf(red, green, blue, solid);

/** A packed `color` that is so `solid` now, from 0 to 1. Where there is none, there is still none. */
export const madeSolid = (color: number, solid: number): number =>
    color ? packedColor(color & 255, (color >>> 8) & 255, (color >>> 16) & 255, eight(solid)) : 0;

/** Whether one of the three corners from `at` on has a color. */
export const isColored = (colors: Numbers, at: number): boolean => (colors[at] | colors[at + 1] | colors[at + 2]) !== 0;

/** Whether there is a color in these. Some files have room for colors, and nothing in it. */
export const hasColors = (colors: Numbers): boolean => colors.some((color) => color > CLEAR);

const eight = (part: number): number => Math.round(Math.min(Math.max(part, 0), 1) * 255);
