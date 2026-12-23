// A photo of any of the formats, and what is asked of all of them in the same way.

import type { Item } from "glint";
import { readCr3 } from "./cr3.ts";
import { directoryAt, numberIn } from "./directories.ts";
import { exifText, MAIN, SHOT, type Exif } from "./exif.ts";
import type { Found, Look, Reader, Said } from "./found.ts";
import { readHeic } from "./heic.ts";
import { datasetsIn, type Dataset } from "./iptc.ts";
import { readJpeg } from "./jpeg.ts";
import { readPng } from "./png.ts";
import { readRaf } from "./raf.ts";
import { sourceOf, type Source } from "./source.ts";
import { readTiff } from "./tiff.ts";
import { readWebp } from "./webp.ts";
import { propertiesIn, type XmpProperty } from "./xmp.ts";

/** Each finds out by the first bytes whether a file is for it. What a file is called says little: many a .png is a JPEG. */
const READERS: readonly Reader[] = [readJpeg, readPng, readWebp, readCr3, readHeic, readRaf, readTiff];

export interface Photo extends Found {
    readonly item: Item;
    readonly source: Source;
}

/**
 * Reads what a file says of itself. There is nothing when it isn't a photo of one of these formats. When it `isQuick`, it
 * looks only at what stands before the picture.
 */
export async function photoIn(item: Item, isQuick = false): Promise<Photo | undefined> {
    const source = sourceOf(item);
    for (const read of READERS) {
        const found = await read(source, isQuick);
        if (found) return { ...found, item, source };
    }
    return undefined;
}

/** What the photo itself says, and then the others that are in the same file. */
export async function* allSaid(photo: Found): AsyncGenerator<Said> {
    yield photo;
    if (photo.others) yield* photo.others();
}

export const propertiesOf = async ({ xmp }: Said): Promise<XmpProperty[]> =>
    (await Promise.all(xmp.map(propertiesIn))).flat();

export const datasetsOf = async ({ iptc }: Said): Promise<Dataset[]> =>
    (await Promise.all(iptc.map(datasetsIn))).flat();

/** How many bytes there are in the photo that can't be read here. */
export const unreadSize = ({ unread = [] }: Found): number => unread.reduce((sum, { size }) => sum + size, 0);

/** What has to stay so that the photo looks as it does. */
export async function lookOf({ exif: [exif], profile }: Found): Promise<Look> {
    const orientation = (await numberIn(exif?.main, MAIN.orientation)) ?? 1;
    return {
        orientation: orientation >= 1 && orientation <= 8 ? orientation : 1,
        isAdobeRgb: !profile?.length && exif !== undefined && (await isAdobeRgb(exif)),
    };
}

/** The colors of a camera that is set to Adobe RGB. EXIF has no number for them, so another directory says it. */
async function isAdobeRgb({ shot }: Exif): Promise<boolean> {
    const at = (await numberIn(shot, SHOT.interoperability)) ?? 0;
    return shot !== undefined && (await exifText(await directoryAt(shot.block, at), 1)) === "R03";
}
