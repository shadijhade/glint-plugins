// What a JPEG says of itself before its picture begins. With that it can stand in a PDF as it is.

import { integerAt, joined, latin, type Bytes } from "../pdf/bytes.ts";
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

/**
 * A JPEG without what it says of its colors, of how it was held and of all else, and without the small copy of itself
 * that it can have. A PDF doesn't look at that, so its picture is what the numbers in the JPEG say.
 */
export function bareJpeg(bytes: Bytes): Bytes {
    // Some PDFs have a few other bytes before it.
    const start = latin(bytes.subarray(0, 1024)).indexOf("\xff\xd8");
    if (start < 0) return bytes;
    const kept = [bytes.subarray(0, start + 2)];
    for (let mark = nextMark(bytes, start + 2); mark < bytes.length;) {
        const kind = bytes[mark + 1];
        // What some phones write behind the picture, such as a film of the same moment, isn't shown by a PDF.
        if (kind === END) return joined([...kept, bytes.subarray(mark, mark + 2)]);
        const end = endOfPart(bytes, mark);
        // The numbers of a scan stand between its head and the next mark.
        const next = nextMark(bytes, end, kind === SCAN);
        kept.push(kind >= JFIF ? aboutColors(bytes.subarray(mark, end)) : bytes.subarray(mark, next));
        mark = next;
    }
    return joined(kept);
}

/**
 * What a part says of how the numbers become colors. Only the one that nearly every JPEG begins with does, and that of
 * Adobe's programs. All others say how it was held, where, or any words.
 */
function aboutColors(part: Bytes): Bytes {
    const name = latin(part.subarray(4, 9));
    const isJfif = part[1] === JFIF && name === "JFIF\0";
    if (!isJfif && !(part[1] === ADOBE && name === "Adobe")) return new Uint8Array();
    const head = part.slice(0, isJfif ? 18 : 16);
    head.set([0, head.length - 2], 2);
    // The last two bytes of the first one say how large the copy is that follows it.
    return head.fill(0, 16);
}

/** Where the next part begins from `at` on, or where the bytes end. */
function nextMark(bytes: Bytes, at: number, isInScan = false): number {
    let mark = bytes.indexOf(0xff, at);
    while (mark >= 0 && (isWithin(bytes[mark + 1]) || (isInScan && isDamage(bytes, mark)))) {
        mark = bytes.indexOf(0xff, mark + 1);
    }
    return mark < 0 ? bytes.length : mark;
}

/** Whether no part begins with such a mark: it stands within a scan, or it is no mark, as with a 0. */
const isWithin = (kind: number) => kind < FRAMES[0] || (kind >= 0xd0 && kind < END) || kind === 0xff;

/** Whether what looks like a part with words is only a broken place in a scan, as no other part follows it. */
const isDamage = (bytes: Bytes, mark: number) => bytes[mark + 1] >= JFIF && bytes[endOfPart(bytes, mark)] !== 0xff;

/** Where the part ends that begins with this `mark`. The two bytes that say how long it is count too. */
const endOfPart = (bytes: Bytes, mark: number) => mark + 2 + Math.max(2, integerAt(bytes, mark + 2, 2));

/** A part of a JPEG: of which kind it is, and what is in it. */
interface Part {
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
            yield { kind, bytes: await read(at + 4, end - at - 4) };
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
