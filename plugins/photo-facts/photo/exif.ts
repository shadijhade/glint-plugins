// EXIF: what a camera writes into its photos. It is made of directories, and each thing that it says has a number.

import { latin, textOf, type Bytes } from "./bytes.ts";
import { blockIn, bytesIn, directoryAt, numberIn, type Directory } from "./directories.ts";
import { partOf, type Source } from "./source.ts";

/** The directories of EXIF. A photo needn't have all of them. */
export interface Exif {
    /** About the picture and the camera. */
    readonly main?: Directory;
    /** How it was taken. */
    readonly shot?: Directory;
    /** Where it was taken. */
    readonly place?: Directory;
    /** A small copy of the picture. */
    readonly small?: Directory;
}

/** The numbers of what says where the directories are, how the picture looks, and where else there is something. */
export const MAIN = {
    width: 0x0100,
    height: 0x0101,
    colors: 0x0106,
    orientation: 0x0112,
    others: 0x014a,
    xmp: 0x02bc,
    iptc: 0x83bb,
    photoshop: 0x8649,
    shot: 0x8769,
    profile: 0x8773,
    place: 0x8825,
    dngVersion: 0xc612,
    cropped: 0xc620,
} as const;

/** The same for the directory `shot`. */
export const SHOT = {
    colorSpace: 0xa001,
    width: 0xa002,
    height: 0xa003,
    interoperability: 0xa005,
    notes: 0x927c,
} as const;

/** The same for the directory `small`. */
export const SMALL = { length: 0x0202 } as const;

/** Reads the directories of what begins here. There are none when it isn't EXIF. */
export async function exifIn(source: Source): Promise<Exif | undefined> {
    // Only in a JPEG this has to stand before them, but some programs write it into all others, too.
    const isNamed = latin(await source.read(0, 5)) === "Exif\0";
    const block = await blockIn(isNamed ? partOf(source, 6) : source);
    if (!block) return undefined;
    const main = await directoryAt(block, block.first);
    const below = async (tag: number) => directoryAt(block, (await numberIn(main, tag)) ?? 0);
    return {
        main,
        shot: await below(MAIN.shot),
        place: await below(MAIN.place),
        small: await directoryAt(block, main?.next ?? 0),
    };
}

/** The texts that Windows writes for its own properties of a file. */
const [FIRST_OF_WINDOWS, LAST_OF_WINDOWS] = [0x9c9b, 0x9c9f];

/** The comment of the person, which has eight letters before it that say how it is written. */
const COMMENT = 0x9286;

/** A text of EXIF. It is empty when there is none. */
export async function exifText(directory: Directory | undefined, tag = 0): Promise<string> {
    const bytes = await bytesIn(directory, tag);
    if (tag >= FIRST_OF_WINDOWS && tag <= LAST_OF_WINDOWS) return wideText(bytes, true);
    if (tag !== COMMENT) return textOf(bytes);
    const [way, text] = [latin(bytes.subarray(0, 8)), bytes.subarray(8)];
    if (way !== "UNICODE\0") return textOf(/^(?:ASCII|JIS)?\0+$/.test(way) ? text : bytes);
    // It should be in the byte order of all else, but some programs always write it in the other one. In most languages the
    // first letter has a zero in one of its two bytes, and that is the greater one.
    const isLittle = text[0] && text[1] ? directory?.block.isLittle : text[1] === 0;
    return wideText(text, isLittle === true);
}

/** A text with two bytes for each letter, up to the first zero. */
function wideText(bytes: Bytes, isLittle: boolean): string {
    const [text] = new TextDecoder(isLittle ? "utf-16le" : "utf-16be").decode(bytes).split("\0");
    return text.trim();
}
