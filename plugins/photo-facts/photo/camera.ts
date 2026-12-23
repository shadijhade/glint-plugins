// What a photo was taken with, in the words that people have for it.

import { format } from "glint";
import type { Answers } from "./answers.ts";
import { latin } from "./bytes.ts";
import { blockIn, directoryAt, numberIn, numbersIn, type Block } from "./directories.ts";
import { exifText, SHOT, type Exif } from "./exif.ts";
import type { Said } from "./found.ts";
import { partOf } from "./source.ts";

/** What a company calls itself beside its name. */
const COMPANY = /[ ,]+(?:corporation|corp|company|co|ltd|inc|ag|gmbh|imaging|optical|camera|computer|techwin)\b.*$/i;

/** The range of a lens: how long it can be, and how wide it can open at both ends. */
const RANGE = { shot: 0xa432, main: 0xc630 };

export async function cameraOf(answers: Answers): Promise<string> {
    const make = (await answers.text("make")).replace(COMPANY, "");
    const model = await answers.text("model");
    // Many a model has the name of its maker in it already: "NIKON D850" by "NIKON CORPORATION".
    const isNamed = make.split(" ").some((word) => model.toLowerCase().startsWith(word.toLowerCase()));
    return isNamed ? model : `${make} ${model}`.trim();
}

export async function lensOf({ exif }: Said, answers: Answers): Promise<string> {
    const named = await answers.text("lens");
    if (named) return named;
    const make = await answers.text("make");
    for (const one of exif) {
        const lens = (await lensInNotes(one, make)) || rangeText(await rangeIn(one));
        if (lens) return lens;
    }
    return "";
}

async function rangeIn({ main, shot }: Exif): Promise<number[]> {
    const range = await numbersIn(shot, RANGE.shot);
    return range.length ? range : numbersIn(main, RANGE.main);
}

/** Looks for the lens in the makers' own notes, where it stood before EXIF had a place for it. Four of them can be read. */
async function lensInNotes({ shot }: Exif, make: string): Promise<string> {
    const notes = shot?.entries.get(SHOT.notes);
    if (!shot || !notes) return "";
    const { block } = shot;
    const own = partOf(block.source, notes.at);
    const sign = latin(await own.read(0, 10));
    if (/^canon/i.test(make)) return exifText(await directoryAt(block, notes.at), 0x0095);
    if (sign.startsWith("Panasonic")) return exifText(await directoryAt(block, notes.at + 12), 0x0051);
    if (sign.startsWith("Nikon\0\x02")) {
        const inside = await blockIn(partOf(own, 10));
        return rangeText(await numbersIn(inside && (await directoryAt(inside, inside.first)), 0x0084));
    }
    if (sign.startsWith("OLYMPUS\0") || sign.startsWith("OM SYSTEM"))
        return lensOfOlympus({ ...block, source: own }, sign);
    return "";
}

/** Olympus has the lens in a directory of its own. The places in these notes count from where they begin. */
async function lensOfOlympus(block: Block, sign: string): Promise<string> {
    const notes = await directoryAt(block, sign.startsWith("OM") ? 16 : 12);
    return exifText(await directoryAt(block, (await numberIn(notes, 0x2010)) ?? 0), 0x0203);
}

/** "24-70 mm f/2.8" or "18-55 mm f/3.5-5.6". It is empty when nobody knows how long the lens is. */
function rangeText([shortest = 0, longest = 0, wide = 0, narrow = 0]: readonly number[]): string {
    const both = (one: number, other: number) =>
        Array.from(new Set([one, other].filter((number) => number > 0 && Number.isFinite(number))))
            .map((number) => format.number(number, 1))
            .join("-");
    const [length, opening] = [both(shortest, longest), both(wide, narrow)];
    return length && `${length} mm${opening && ` f/${opening}`}`;
}

/** "1/250 s", "f/2.8" and "ISO 400", as many of them as the photo says. */
export async function exposureOf(answers: Answers): Promise<string> {
    const [time, aperture, iso] = [await timeOf(answers), await apertureOf(answers), await isoOf(answers)];
    return [time && timeText(time), aperture && apertureText(aperture), iso && `ISO ${iso}`].filter(Boolean).join(", ");
}

/** How long it took, in seconds. Some cameras say it only as the power of a half. */
export async function timeOf(answers: Answers): Promise<number | undefined> {
    const power = await answers.number("timeAsPower");
    return positive(await answers.number("time")) ?? positive(power === undefined ? undefined : 2 ** -power);
}

/** How wide the lens was open, as photographers count it. */
export async function apertureOf(answers: Answers): Promise<number | undefined> {
    const power = await answers.number("apertureAsPower");
    return positive(await answers.number("aperture")) ?? positive(power === undefined ? undefined : 2 ** (power / 2));
}

/** How sensitive it was. The first number has only two bytes, and the greatest stands for one that is too large for them. */
export async function isoOf(answers: Answers): Promise<number | undefined> {
    const iso = positive(await answers.number("iso"));
    if (iso !== 65535) return iso;
    return (await answers.number("isoOfOutput")) ?? (await answers.number("isoAdvised")) ?? iso;
}

const positive = (number: number | undefined): number | undefined => (number && number > 0 ? number : undefined);

/** Long times are written as they are, and short ones as a part of a second. */
export const timeText = (seconds: number): string =>
    seconds < 0.3 ? `1/${Math.round(1 / seconds)} s` : `${format.number(seconds, 1)} s`;

export const apertureText = (aperture: number): string => `f/${format.number(aperture, 1)}`;
