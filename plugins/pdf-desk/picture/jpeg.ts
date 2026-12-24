// What a JPEG says of itself before its picture begins. With that it can stand in a PDF as it is.

import { integerAt, joined, latin, type Bytes } from "../pdf/bytes.ts";
import { sourceOfBytes } from "../pdf/source.ts";
import { heldIn } from "./exif.ts";

export interface Jpeg {
    readonly width: number;
    readonly height: number;
    /** How many colors each pixel is made of: 1 is grey, 3 are colors for a screen, and 4 are for print. */
    readonly components: number;
    /** Whether the four colors for print say how little ink there is, as Adobe's programs write them. */
    readonly isInverted: boolean;
    /** From 1 to 8, as in EXIF. 1 is upright. */
    readonly orientation: number;
    /** Pixels in an inch. */
    readonly density?: number;
    /** What its colors are exactly (ICC). It is empty when it doesn't say it. */
    readonly profile: Bytes;
}

const [START, SCAN, END] = [0xd8, 0xda, 0xd9];
const [JFIF, EXIF, PROFILE, ADOBE] = [0xe0, 0xe1, 0xe2, 0xee];

/** The kinds of JPEG that PDF knows: those that are read from the top down, and those that get clearer step by step. */
const FRAMES = [0xc0, 0xc1, 0xc2];

/** Reads the parts before the picture. There is nothing when this is no JPEG, or one of a kind that PDF doesn't know. */
export async function jpegIn(read: (at: number, length: number) => Promise<Bytes>): Promise<Jpeg | undefined> {
    let held = heldIn(new Uint8Array());
    let density: number | undefined;
    let isInverted = false;
    const profile: Bytes[] = [];
    for await (const { kind, bytes } of partsOf(read)) {
        const name = latin(bytes.subarray(0, 12));
        if (kind === JFIF && name.startsWith("JFIF\0")) density = densityOf(bytes);
        else if (kind === EXIF && name.startsWith("Exif\0")) held = heldIn(bytes.subarray(6));
        // It can be cut into several parts. The byte before the last of these 14 says which one this is.
        else if (kind === PROFILE && name === "ICC_PROFILE\0") profile[bytes[12]] = bytes.subarray(14);
        else if (kind === ADOBE && name.startsWith("Adobe")) isInverted = true;
        else if (FRAMES.includes(kind)) {
            const [bits, components] = [bytes[0], bytes[5]];
            const [height, width] = [integerAt(bytes, 1, 2), integerAt(bytes, 3, 2)];
            if (bits !== 8 || ![1, 3, 4].includes(components) || !width || !height) return undefined;
            return {
                width,
                height,
                components,
                isInverted: isInverted && components === 4,
                orientation: held.orientation,
                density: density ?? held.density,
                profile: joined(profile.filter(Boolean)),
            };
        }
    }
    return undefined;
}

/** Whether a part belongs to the picture. The others say something of it: how it was held, where, or any words. */
const isNeeded = (kind: number) => kind <= JFIF || kind === ADOBE;

/**
 * A JPEG without what it says of its colors, of how it was held and of all else. A PDF doesn't look at that, so its
 * picture is what the numbers in the JPEG say.
 */
export async function bareJpeg(bytes: Bytes): Promise<Bytes> {
    const kept = [bytes.subarray(0, 2)];
    let end = 2;
    for await (const part of partsOf(sourceOfBytes(bytes).read)) {
        if (isNeeded(part.kind)) kept.push(bytes.subarray(part.at, part.end));
        end = part.end;
    }
    return joined([...kept, bytes.subarray(end, endOfPicture(bytes, end))]);
}

/** Whether no length follows this kind of mark. With a 0, it is no mark, but a byte of the scan. */
const standsAlone = (kind: number) => kind < FRAMES[0] || (kind >= 0xd0 && kind <= END) || kind === 0xff;

/**
 * Where the picture ends that begins at `at`: behind its last scan. What some phones write there, such as a film of the
 * same moment, isn't shown by a PDF.
 */
function endOfPicture(bytes: Bytes, at: number): number {
    for (let mark = bytes.indexOf(0xff, at); mark >= 0; mark = bytes.indexOf(0xff, at)) {
        const kind = bytes[mark + 1];
        if (kind === END) return mark + 2;
        at = mark + (standsAlone(kind) ? 1 : 2 + integerAt(bytes, mark + 2, 2));
    }
    return bytes.length;
}

/** A part of a JPEG: from where to where it is, of which kind, and what is in it. */
interface Part {
    readonly at: number;
    readonly end: number;
    readonly kind: number;
    readonly bytes: Bytes;
}

/** The parts before the picture. */
async function* partsOf(read: (at: number, length: number) => Promise<Bytes>): AsyncGenerator<Part> {
    const start = await read(0, 2);
    if (start[0] !== 0xff || start[1] !== START) return;
    for (let at = 2; ;) {
        const [mark, kind, high, low] = await read(at, 4);
        if (mark !== 0xff || low === undefined || kind === SCAN || kind === END) return;
        // There can be any number of these bytes before a part.
        if (kind === 0xff) at += 1;
        else {
            const end = at + 2 + high * 256 + low;
            yield { at, end, kind, bytes: await read(at + 4, end - at - 4) };
            at = end;
        }
    }
}

/** What stands in the part that nearly every JPEG begins with. It has a shape instead of a density when the unit is 0. */
function densityOf(bytes: Bytes): number | undefined {
    const [unit, density] = [bytes[7], integerAt(bytes, 8, 2)];
    if (!unit || density < 2) return undefined;
    return unit === 2 ? density * 2.54 : density;
}
