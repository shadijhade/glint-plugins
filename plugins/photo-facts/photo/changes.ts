// What has to change in the file of a photo so that it says less, or something else. The picture itself stays as it is.

import { latin, toBytes } from "./bytes.ts";
import type { Directory } from "./directories.ts";
import { blank, damaged, inOrder, type Edit, type Span } from "./edit.ts";
import { erased, without } from "./erase.ts";
import { MAIN } from "./exif.ts";
import type { Said } from "./found.ts";
import { allSaid, datasetsOf, lookOf, propertiesOf, type Photo } from "./photo.ts";
import { clockTimeIn, withTime, type ClockTime } from "./when.ts";

const SPACE = 0x20;

/**
 * What says in XMP or in IPTC where a photo was taken, or one that was put into it. The last two kinds are those of
 * drones, which also say how high they flew and what they aimed at, and of whoever else has a name of their own for
 * degrees.
 */
const PLACES =
    /(?:^|\/)(?:exif:GPS|photoshop:(?:City|State|Country)|Iptc4xmpCore:(?:Location|CountryCode)|Iptc4xmpExt:Location|xmpDM:shotLocation|drone-\w+:(?:Gps|LRFTarget|(?:Absolute|Relative)Altitude)|[^/:]+:\w*(?:Latitude|Longt?itude))/;

/** The times in EXIF: when the file was changed, when the photo was taken, and when it was made digital. */
const TIMES_IN_EXIF = { main: [0x0132], shot: [0x9003, 0x9004] };

const TIMES_IN_XMP =
    /^(?:exif:DateTime(?:Original|Digitized)|xmp:(?:Create|Modify|Metadata)Date|photoshop:DateCreated|tiff:DateTime)$/;

/** The numbers of the days in IPTC, each with that of the time that belongs to it: taken, and made digital. */
const TIMES_IN_IPTC = [
    [55, 60],
    [62, 63],
];

/** How far apart two times can be, in milliseconds, that a camera has written for one photo. */
const NEAR = 60_000;
const DAY = 24 * 60 * 60_000;

/** Whether something with this name says where a photo was taken. */
export const isPlace = (name: string): boolean => PLACES.test(name);

/** What has to change so that a photo doesn't say any more where it was taken. */
export async function withoutPlace(photo: Photo): Promise<Edit[]> {
    const edits: Edit[] = [];
    for await (const said of allSaid(photo)) edits.push(...(await placeIn(said)));
    return real(photo, edits);
}

/** Whether a photo says where it was taken. The others in the file are read only when the photo itself doesn't say it. */
export async function saysPlace(photo: Photo): Promise<boolean> {
    for await (const said of allSaid(photo)) if ((await placeIn(said)).length) return true;
    return false;
}

async function placeIn(said: Said): Promise<Edit[]> {
    const edits: Edit[] = [];
    for (const { main, place } of said.exif) {
        // Many cameras write this directory always, and in it only the number of its version, which is 0.
        if (!place || Array.from(place.entries.keys()).every((tag) => tag === 0)) continue;
        edits.push(...erased(place), ...(main ? await without(main, (tag) => tag === MAIN.place) : []));
    }
    for (const { name, at, length } of [...(await propertiesOf(said)), ...(await datasetsOf(said))]) {
        if (isPlace(name)) edits.push(blank(at, length, SPACE));
    }
    return edits;
}

/** What has to change so that nothing is left but the picture. Nothing can, for a raw file. */
export async function withoutAll(photo: Photo): Promise<Edit[]> {
    return photo.bare ? real(photo, await photo.bare(await lookOf(photo))) : [];
}

/**
 * What has to change so that a photo that says it was `taken` then says that it was at the `right` time. All times in it
 * that are the same go along. Another one was written later, by a program on a PC whose clock was right.
 */
export async function withTaken(photo: Photo, taken: ClockTime, right: ClockTime): Promise<Edit[]> {
    const edits: Edit[] = [];
    for await (const said of allSaid(photo)) {
        for (const spans of await timesIn(said)) {
            const texts = spans.map(async ({ at, length }) => latin(await photo.source.read(at, length)));
            const text = (await Promise.all(texts)).join(" ");
            const time = clockTimeIn(text);
            const isDay = text.replace(/\D/g, "").length === 8;
            const apart = (time ?? Infinity) - (isDay ? Math.floor(taken / DAY) * DAY : taken);
            if (Math.abs(apart) > NEAR) continue;
            const moved = withTime(text, isDay ? right : right + apart);
            let from = 0;
            for (const { at, length } of spans) {
                // What is behind the time stays. If more is said to belong to it than does, that is another one.
                let to = from + length;
                while (to > from && moved[to - 1] === text[to - 1]) to--;
                edits.push({ at, length: to - from, data: toBytes(moved.slice(from, to)) });
                from += length + 1;
            }
        }
    }
    return real(photo, edits);
}

/** Where the times stand. One in IPTC is in two pieces, the day and the time. */
async function timesIn(said: Said): Promise<Span[][]> {
    const inExif = said.exif.flatMap(({ main, shot }) => [
        ...spansOf(main, TIMES_IN_EXIF.main),
        ...spansOf(shot, TIMES_IN_EXIF.shot),
    ]);
    const properties = (await propertiesOf(said)).filter(
        ({ name, values }) => TIMES_IN_XMP.test(name) && values.length,
    );
    const datasets = await datasetsOf(said);
    const { created } = said;
    return [
        ...inExif.map((span) => [span]),
        ...(created ? [[{ at: created.start, length: created.size }]] : []),
        ...properties.map(({ valueAt, values: [{ length }] }) => [{ at: valueAt, length }]),
        ...TIMES_IN_IPTC.map((numbers) =>
            numbers.flatMap((wanted) => datasets.find(({ number }) => number === wanted) ?? []),
        ),
    ];
}

function spansOf(directory: Directory | undefined, tags: readonly number[]): Span[] {
    if (!directory) return [];
    const { block, entries } = directory;
    const found = tags.flatMap((tag) => entries.get(tag) ?? []);
    return found.map(({ at, length }) => ({ at: block.source.start + at, length }));
}

/** Those of the `edits` that make a difference, and what else has to be right in the file then. */
async function real(photo: Photo, edits: readonly Edit[]): Promise<Edit[]> {
    const changes: Edit[] = [];
    for (const edit of inOrder(edits)) {
        if (edit.at + edit.length > photo.source.size) throw damaged();
        const now = await photo.source.read(edit.at, edit.length);
        const isSame = now.length === edit.data.length && now.every((byte, at) => byte === edit.data[at]);
        if (!isSame) changes.push(edit);
    }
    return changes.length && photo.sealed ? photo.sealed(changes) : changes;
}
