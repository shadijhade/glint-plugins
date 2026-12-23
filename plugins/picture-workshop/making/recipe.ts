// What "Resize and convert" does to a picture: its settings, and the steps that come of them for a picture of some size.

import type { Picture } from "glint";

export interface Size {
    width: number;
    height: number;
}

/** What the person has set. */
export interface Recipe {
    size: "same" | "longest" | "width" | "height" | "percent";
    pixels: number;
    percent: number;
    /** Whether a picture that is smaller than that becomes larger. */
    enlarges: boolean;
    /** "same", a shape such as "16:9", or "other" for the one that is typed as `otherShape`. */
    shape: string;
    otherShape: string;
    /** How a picture gets that shape: its edges are cut off, or it is put on a ground. */
    by: "cut" | "ground";
    /** What is left of a picture whose edges are cut off. */
    keep: "start" | "middle" | "end";
    /** The color of the ground: "#ffffff". */
    ground: string;
    turn: number;
    flip: "none" | "sideways" | "upside down";
    brightness: number;
    contrast: number;
    saturation: number;
    sharpness: number;
    /** "same", or the type of a format. */
    format: string;
    quality: number;
    /** How the new files are called: "{name} small". */
    names: string;
}

/** A picture for which a recipe was followed. */
export interface Followed {
    /** The picture as it was, but as large as the new one and in its shape, so that the two can be compared. */
    before: Picture;
    after: Picture;
    size: Size;
}

/** How much wider than high a shape is that is written as "16:9". It is nothing when that is no shape. */
export function ratioOf(shape: string): number | undefined {
    const [, width, height] = /^\s*(\d+(?:[.,]\d+)?)\s*[:/x×]\s*(\d+(?:[.,]\d+)?)\s*$/.exec(shape) ?? [];
    const ratio = Number(width?.replace(",", ".")) / Number(height?.replace(",", "."));
    return ratio > 0 && ratio < Infinity ? ratio : undefined;
}

/** Follows the `recipe` for a `picture` of this `size`. When it `isSolid`, its see-through places get the ground's color. */
export function follow(picture: Picture, size: Size, recipe: Recipe, isSolid: boolean): Followed {
    const turned = turnedBy(picture, recipe);
    const whole = recipe.turn % 180 ? { width: size.height, height: size.width } : size;
    const ratio = ratioOf(recipe.shape === "other" ? recipe.otherShape : recipe.shape);
    const framed = ratio === undefined ? whole : inShape(whole, ratio, recipe.by);
    const isCut = framed.width < whole.width || framed.height < whole.height;
    const part = scaleOf(framed, recipe);

    const target = scaled(framed, part);
    const own = isCut ? target : scaled(whole, part);
    const cropped = isCut ? cut(turned, whole, framed, recipe.keep) : turned;
    const before = part === 1 ? cropped : cropped.resize(own.width, own.height);
    const isOnGround = isSolid || own.width < target.width || own.height < target.height;
    const finished = (picture: Picture) =>
        isOnGround ? picture.on(target.width, target.height, recipe.ground) : picture;
    return { before: finished(before), after: finished(touchedUp(before, recipe)), size: target };
}

/** `size` with each side multiplied by `part`, in whole pixels. */
export function scaled({ width, height }: Size, part: number): Size {
    return { width: Math.max(1, Math.round(width * part)), height: Math.max(1, Math.round(height * part)) };
}

function turnedBy(picture: Picture, { turn, flip }: Recipe): Picture {
    const turned = turn ? picture.turn(turn) : picture;
    return flip === "none" ? turned : turned.flip(flip);
}

/** The largest size of that shape within a picture, or the smallest one around it. */
function inShape({ width, height }: Size, ratio: number, by: Recipe["by"]): Size {
    const isWider = width / height > ratio;
    return isWider === (by === "cut")
        ? { width: Math.max(1, Math.round(height * ratio)), height }
        : { width, height: Math.max(1, Math.round(width / ratio)) };
}

function cut(picture: Picture, whole: Size, left: Size, keep: Recipe["keep"]): Picture {
    const part = { start: 0, middle: 0.5, end: 1 }[keep];
    const x = Math.round((whole.width - left.width) * part);
    const y = Math.round((whole.height - left.height) * part);
    return picture.crop(x, y, left.width, left.height);
}

/** By what the sides of a picture are multiplied. */
function scaleOf({ width, height }: Size, { size, pixels, percent, enlarges }: Recipe): number {
    switch (size) {
        case "same":
            return 1;
        case "percent":
            return percent / 100;
        default: {
            const side = { longest: Math.max(width, height), width, height }[size];
            return enlarges ? pixels / side : Math.min(1, pixels / side);
        }
    }
}

function touchedUp(picture: Picture, { brightness, contrast, saturation, sharpness }: Recipe): Picture {
    const isAdjusted = brightness !== 0 || contrast !== 0 || saturation !== 0;
    const adjusted = isAdjusted ? picture.adjust({ brightness, contrast, saturation }) : picture;
    return sharpness > 0 ? adjusted.sharpen(sharpness) : adjusted;
}
