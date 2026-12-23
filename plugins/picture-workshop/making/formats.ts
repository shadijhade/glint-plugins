// The formats of pictures that Glint writes, and which of them a picture gets.

import type { Pixels } from "glint";

/** A format that Glint writes. */
export interface Format {
    /** What the names of its files end in. */
    type: string;
    /** What it is called in {@link Picture.encode}. */
    as: "png" | "jpeg" | "tiff" | "bmp" | "gif" | "heic";
    title: string;
    /** Whether a lower quality makes its files smaller. */
    hasQuality: boolean;
    /** Whether a picture loses its see-through places in it. */
    isSolid: boolean;
    /** Whether Glint shows the bytes of its files. */
    isShown: boolean;
}

export const JPEG: Format = {
    type: "jpg",
    as: "jpeg",
    title: "JPEG",
    hasQuality: true,
    isSolid: true,
    isShown: true,
};
export const PNG: Format = {
    type: "png",
    as: "png",
    title: "PNG",
    hasQuality: false,
    isSolid: false,
    isShown: true,
};
const HEIC: Format = { type: "heic", as: "heic", title: "HEIC", hasQuality: true, isSolid: true, isShown: false };
const TIFF: Format = { type: "tif", as: "tiff", title: "TIFF", hasQuality: false, isSolid: false, isShown: false };
const GIF: Format = { type: "gif", as: "gif", title: "GIF", hasQuality: false, isSolid: false, isShown: true };
const BMP: Format = { type: "bmp", as: "bmp", title: "BMP", hasQuality: false, isSolid: true, isShown: true };

export const FORMATS: readonly Format[] = [JPEG, PNG, HEIC, TIFF, GIF, BMP];

/** Types of files that can stay what they are, and WebP, which Glint can't write: a PNG keeps all that is in it. */
const KEPT: Record<string, Format> = {
    jpg: JPEG,
    jpeg: JPEG,
    png: PNG,
    webp: PNG,
    tif: TIFF,
    tiff: TIFF,
    gif: GIF,
    bmp: BMP,
};

/** The format for a file of this `type`: the one that is `chosen` by its type, or else the nearest to what it has. */
export function formatFor(type: string, chosen?: string): Format {
    return FORMATS.find((format) => format.type === chosen) ?? KEPT[type] ?? JPEG;
}

/** Whether a picture in a file of this `type` can have see-through places. */
export function canBeSeenThrough(type: string): boolean {
    return ["png", "webp", "gif", "tif", "tiff", "avif"].includes(type);
}

/** Whether a file of this `type` can move or have pages. What else there is in a raw photo is the same picture. */
export function canHaveSeveral(type: string): boolean {
    return ["gif", "webp", "tif", "tiff"].includes(type);
}

/** Whether there is a see-through place among these pixels. */
export function isSeenThrough({ data }: Pixels): boolean {
    // How solid a pixel is stands behind its three colors. A bit less than all can come from making a picture smaller.
    for (let at = 3; at < data.length; at += 4) {
        if (data[at] < 250) return true;
    }
    return false;
}
