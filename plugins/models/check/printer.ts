// Whether there is room for a model in a printer, and how much plastic it takes. All lengths are in millimeters.

import type { Vector } from "../model/model.ts";

/** How large a thing can be that a printer makes. */
export interface Room {
    readonly width: number;
    readonly depth: number;
    readonly height: number;
}

/** How a model fits: as it stands, on another of its sides, or only when it is as small as this part of its size. */
export type Fit = "standing" | "lying" | number;

export function fitOf(sides: Vector, { width, depth, height }: Room): Fit {
    const [wide, deep, high] = sides;
    // On the plate it can be turned by a quarter.
    const part = Math.max(
        Math.min(width / wide, depth / deep, height / high),
        Math.min(width / deep, depth / wide, height / high),
    );
    if (part >= 1) return "standing";
    const room = [width, depth, height].sort(bySize);
    return sides.toSorted(bySize).every((side, at) => side <= room[at]) ? "lying" : part;
}

const bySize = (one: number, other: number): number => one - other;

/** How many grams a cubic centimeter of the usual plastics has. */
const DENSITIES = { PLA: 1.24, PETG: 1.27, ABS: 1.04, ASA: 1.07, TPU: 1.21, PA: 1.14 };

export type Plastic = keyof typeof DENSITIES;

/** How thick a slicer makes walls, floors and roofs unless it is told otherwise. */
const WALL = 0.85;

/** How thick the filament is that nearly all printers take. */
const FILAMENT = 1.75;

/** How much plastic goes into a model with this `surface` and `volume`, when its inside is filled to a part of 1. */
export function plasticIn(surface: number, volume: number, filling: number): number {
    const walls = Math.min(surface * WALL, volume);
    return walls + (volume - walls) * filling;
}

/** How many grams so much plastic has. */
export const weightOf = (volume: number, plastic: Plastic): number => (volume / 1000) * DENSITIES[plastic];

/** How many meters of filament it is. */
export const lengthOf = (volume: number): number => volume / (Math.PI * (FILAMENT / 2) ** 2) / 1000;
