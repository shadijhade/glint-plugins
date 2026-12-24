// How the numbers of a model read: its dimensions, its surface and what it holds.

import { format } from "glint";
import { sizeOf, type Box } from "../model/measure.ts";
import type { Vector } from "../model/model.ts";
import type { Frame } from "../model/placed.ts";
import { say } from "../words.ts";

/** How wide, deep and high something is as it stands, in millimeters. */
export function sidesOf(box: Box, { unit, up }: Frame): Vector {
    const [x, y, z] = sizeOf(box);
    return up === "z" ? [x * unit, y * unit, z * unit] : [x * unit, z * unit, y * unit];
}

/** The three sides of something, given in millimeters: "120 × 80 × 35 mm". What is large is in meters. */
export function sidesText(sides: Vector): string {
    const most = Math.max(...sides);
    const isLarge = asShown(most) >= 1000;
    const digits = digitsFor(isLarge ? most / 1000 : most);
    const [width, depth, height] = sides.map((side) => format.number(isLarge ? side / 1000 : side, digits));
    return isLarge
        ? say("{width} × {depth} × {height} m", { width, depth, height })
        : say("{width} × {depth} × {height} mm", { width, depth, height });
}

/** A surface that is given in square millimeters. */
export function surfaceText(surface: number): string {
    if (asShown(surface) >= 1e6) return say("{number} m²", { number: rounded(surface / 1e6) });
    if (asShown(surface) < 100) return say("{number} mm²", { number: rounded(surface) });
    return say("{number} cm²", { number: rounded(surface / 100) });
}

/** What something holds, given in cubic millimeters. */
export function volumeText(volume: number): string {
    if (asShown(volume) >= 1e9) return say("{number} m³", { number: rounded(volume / 1e9) });
    if (asShown(volume) < 1000) return say("{number} mm³", { number: rounded(volume) });
    return say("{number} cm³", { number: rounded(volume / 1000) });
}

/** A number with the digits that are shown of it. In some files a box of 1 cm³ has 999.99994 mm³. */
const asShown = (number: number): number => Number(number.toPrecision(4));

/** A number with about four digits, whatever its size is. */
export const rounded = (number: number): string => format.number(number, digitsFor(number));

/** How many decimals a number needs for about four digits in all. */
const digitsFor = (number: number): number => Math.min(Math.max(3 - Math.floor(Math.log10(number)), 0), 8);
