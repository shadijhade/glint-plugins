// The little of EXIF that matters for a page: how a camera was held, and how many pixels there are to an inch.

import type { Bytes } from "../pdf/bytes.ts";

export interface Held {
    /** From 1 to 8, where 1 is upright. */
    readonly orientation: number;
    /** Pixels in an inch. */
    readonly density?: number;
}

const [ORIENTATION, X_RESOLUTION, RESOLUTION_UNIT] = [0x0112, 0x011a, 0x0128];

/** The unit that says that the resolution is for a centimeter, and not for an inch. */
const CENTIMETER = 3;

/** Reads what stands behind `Exif` in a JPEG, which is a small TIFF. What is broken in it is as if it weren't there. */
export function heldIn(tiff: Bytes): Held {
    const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.length);
    const isLittle = tiff[0] === 0x49;
    const [short, long] = [
        (at: number) => (at + 2 <= tiff.length ? view.getUint16(at, isLittle) : 0),
        (at: number) => (at + 4 <= tiff.length ? view.getUint32(at, isLittle) : 0),
    ];
    const directory = long(4);
    // Each entry has 12 bytes: what it is, of which type, how many, and the value, or where that is.
    const entries = Array.from({ length: Math.min(short(directory), 200) }, (_, at) => directory + 2 + at * 12);
    const entryOf = (tag: number) => entries.find((at) => short(at) === tag);
    const [orientation, resolution, unit] = [ORIENTATION, X_RESOLUTION, RESOLUTION_UNIT].map(entryOf);
    const turned = orientation === undefined ? 1 : short(orientation + 8);
    const pixels = resolution === undefined ? 0 : long(long(resolution + 8)) / long(long(resolution + 8) + 4);
    const inches = unit !== undefined && short(unit + 8) === CENTIMETER ? 2.54 : 1;
    return {
        orientation: turned >= 1 && turned <= 8 ? turned : 1,
        density: pixels > 0 && Number.isFinite(pixels) ? pixels * inches : undefined,
    };
}
