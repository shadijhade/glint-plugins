// Finds how good and how large a picture can be when its file has to stay below a size.

/** The best quality that is tried, and the lowest with which a photo still looks well. */
const BEST = 95;
const LOWEST = 70;

type Bytes = Uint8Array<ArrayBuffer>;

/** A file that is small enough. */
export interface Fitting {
    bytes: Bytes;
    /** The part that is left of the picture's width and height. */
    part: number;
    /** With which quality it was written, if its format has that. */
    quality?: number;
}

/**
 * Finds the best quality with which a file has at most `most` bytes. Where none is enough, the picture gets fewer pixels,
 * but not less than the `least` part of its width and height: then there is nothing.
 */
export async function bestBelow(
    most: number,
    least: number,
    encode: (part: number, quality: number) => Promise<Bytes>,
): Promise<Fitting | undefined> {
    const small = await largestBelow(most, least, (part) => encode(part, LOWEST));
    if (!small) return undefined;
    let best = { ...small, quality: LOWEST };
    let tooGood = BEST + 1;
    while (tooGood - best.quality > 1) {
        const quality = Math.floor((best.quality + tooGood) / 2);
        const bytes = await encode(small.part, quality);
        if (bytes.length <= most) best = { ...small, bytes, quality };
        else tooGood = quality;
    }
    return best;
}

/** Finds about how many pixels a picture can have so that its file has at most `most` bytes. */
export async function largestBelow(
    most: number,
    least: number,
    encode: (part: number) => Promise<Bytes>,
): Promise<Fitting | undefined> {
    let part = 1;
    for (;;) {
        const bytes = await encode(part);
        if (bytes.length <= most) return { bytes, part };
        if (part <= least) return undefined;
        // The pixels are the square of a side, and the bytes nearly follow them: a smaller picture has a few more in each.
        part = Math.max(least, part * Math.min(0.95, 0.97 * Math.sqrt(most / bytes.length)));
    }
}
