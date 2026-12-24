// Colors as four bytes in one number: red in the lowest eight bits, then green, blue, and how solid it is.

import type { Material } from "./model.ts";

/** The color of these four, each from 0 to 255. */
export const packedColor = (red: number, green: number, blue: number, solid = 255): number =>
    (red | (green << 8) | (blue << 16) | (solid << 24)) >>> 0;

/** The color of these four, each from 0 to 1. */
export const colorOf = (red: number, green: number, blue: number, solid = 1): number =>
    packedColor(eight(red), eight(green), eight(blue), eight(solid));

export const colorOfMaterial = ({ color: [red, green, blue], solid }: Material): number =>
    colorOf(red, green, blue, solid);

const eight = (part: number): number => Math.round(Math.min(Math.max(part, 0), 1) * 255);
