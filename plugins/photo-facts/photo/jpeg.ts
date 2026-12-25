// JPEG: a row of segments. Some say how the picture is packed, and others what there is to say of it.

import { say } from "../words.ts";
import { integerAt, integerBytes, joined, latin, textOf, toBytes, type Bytes } from "./bytes.ts";
import { cut, damaged, type Edit } from "./edit.ts";
import { exifIn, type Exif } from "./exif.ts";
import type { Found, Look, Said, Size } from "./found.ts";
import { inPhotoshop } from "./iptc.ts";
import { isPlain, smallExif } from "./small-exif.ts";
import { hasText, PART, partOf, type Source } from "./source.ts";

interface Segment {
    readonly kind: number;
    /** Where it begins, and how many bytes it has with the four that say what it is. */
    readonly at: number;
    readonly length: number;
    readonly body: Source;
}

const [START, END, SCAN, COMMENT] = [0xd8, 0xd9, 0xda, 0xfe];
/** The kinds from 0xe0 to 0xef are for whatever a program wants to say. */
const [JFIF, EXIF, PROFILE, PHOTOSHOP, ADOBE] = [0xe0, 0xe1, 0xe2, 0xed, 0xee];

/** What such segments begin with. */
const NAMES = {
    jfif: "JFIF\0",
    exif: "Exif\0",
    xmp: "http://ns.adobe.com/xap/1.0/\0",
    moreXmp: "http://ns.adobe.com/xmp/extension/\0",
    profile: "ICC_PROFILE\0",
    pictures: "MPF\0",
    photoshop: "Photoshop 3.0\0",
    adobe: "Adobe",
};

/** The end of `Container:Directory`, in which XMP lists the pictures behind the first one, as Google's phones do. */
const LIST = /:Directory\b/;

/** Behind the name of XMP that is too long for one segment stand a hash, its whole length, and where this piece goes. */
const BEFORE_MORE_XMP = 40;

/** What a `JFIF` says in its 14 bytes. Behind them there can be a small copy of the picture. */
const JFIF_SIZE = 14;

export async function readJpeg(source: Source, isQuick: boolean): Promise<Found | undefined> {
    if (!(await isJpeg(source))) return undefined;
    const { hasPictures, ...said } = await saidIn(source);
    // To find what is behind the picture, all of it has to be read. So it is looked for only when a sign says so: a list of
    // the pictures in the file, or another end than a picture has.
    const hasMore = hasPictures || (!isQuick && latin(await source.read(source.size - 2, 2)) !== "\xff\xd9");
    let rest: Promise<Source> | undefined;
    const behind = () => (rest ??= behindJpeg(source));
    return {
        ...said,
        format: "JPEG",
        others: hasMore ? () => othersIn(behind) : undefined,
        behind: hasMore ? behind : undefined,
        bare: (look) => bareJpeg(source, look),
    };
}

/** What the segments before the picture say, and whether one of them lists other pictures in the file. */
async function saidIn(source: Source) {
    let size: Size | undefined;
    let hasPictures = false;
    const exif: Exif[] = [];
    const xmp: Source[] = [];
    const iptc: Source[] = [];
    const unread: Source[] = [];
    const profile: Bytes[] = [];
    const texts: (readonly [string, string])[] = [];
    let end = 2;
    for await (const { kind, at, length, body } of segmentsOf(source)) {
        end = at + length;
        const name = latin(await body.read(0, 40));
        const after = (before: string, more = 0) => partOf(body, before.length + more);
        if (isFrame(kind)) {
            const frame = await body.read(0, 5);
            size = { width: integerAt(frame, 3, 2), height: integerAt(frame, 1, 2) };
        } else if (kind === EXIF && name.startsWith(NAMES.exif)) {
            const found = await exifIn(body);
            if (found) exif.push(found);
            else unread.push(body);
        } else if (kind === EXIF && name.startsWith(NAMES.xmp)) {
            const packet = after(NAMES.xmp);
            xmp.push(packet);
            hasPictures ||= await hasText(packet, LIST);
        } else if (kind === EXIF && name.startsWith(NAMES.moreXmp)) xmp.push(after(NAMES.moreXmp, BEFORE_MORE_XMP));
        else if (kind === PHOTOSHOP && name.startsWith(NAMES.photoshop)) {
            const found = await inPhotoshop(after(NAMES.photoshop));
            iptc.push(...found.iptc);
            unread.push(...found.others);
        } else if (kind === PROFILE && name.startsWith(NAMES.profile)) {
            // It can be cut into pieces. The first of the two bytes behind its name says which one this is.
            const piece = await after(NAMES.profile).read(0, body.size);
            profile[piece[0]] = piece.subarray(2);
        } else if (kind === PROFILE && name.startsWith(NAMES.pictures)) hasPictures = true;
        else if (kind === COMMENT) texts.push([say("Comment"), textOf(await body.read(0, body.size))]);
        else if (kind === JFIF && name.startsWith(NAMES.jfif)) unread.push(partOf(body, JFIF_SIZE));
        else if (!isNeeded(kind, name)) unread.push(body);
    }
    // In a damaged file, something else can stand where a segment should begin.
    const [mark = 0xff] = await source.read(end, 1);
    if (mark !== 0xff) unread.push(partOf(source, end));
    return { size, exif, xmp, iptc, profile: joined(profile.filter(Boolean)), texts, unread, hasPictures };
}

async function isJpeg(source: Source): Promise<boolean> {
    const [first, second, third] = await source.read(0, 3);
    return first === 0xff && second === START && third === 0xff;
}

/** Whether a segment says how large the picture is: one of 13 kinds, for the ways in which a picture can be packed. */
const isFrame = (kind: number): boolean => kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind);

/** The segments before the packed picture. */
async function* segmentsOf(source: Source): AsyncGenerator<Segment> {
    for (let at = 2; ;) {
        const [mark, kind, high, low] = await source.read(at, 4);
        if (mark !== 0xff || kind === SCAN || kind === END || low === undefined) return;
        // There can be any number of these bytes before a segment.
        if (kind === 0xff) at += 1;
        else {
            const length = 2 + high * 256 + low;
            yield { kind, at, length, body: partOf(source, at + 4, length - 4) };
            at += length;
        }
    }
}

/** What the JPEGs `behind` the first one say: large previews, or how bright a picture is to be on a good screen. */
async function* othersIn(behind: () => Promise<Source>): AsyncGenerator<Said> {
    const rest = await behind();
    const found = await readJpeg(rest, true);
    if (!found) return;
    yield found;
    yield* othersIn(() => behindJpeg(rest));
}

/** What stands behind the picture, without the zeros that some cameras put there. */
async function behindJpeg(source: Source): Promise<Source> {
    for (let at = (await endOf(source)) ?? source.size; ; at += PART) {
        const bytes = await source.read(at, PART);
        const filled = bytes.findIndex((byte) => byte !== 0);
        if (filled >= 0 || !bytes.length) return partOf(source, at + Math.max(filled, 0));
    }
}

/** Where the picture ends. Nobody can say that of a file in which something else stands where a segment should begin. */
async function endOf(source: Source): Promise<number | undefined> {
    let at = 2;
    for await (const segment of segmentsOf(source)) at = segment.at + segment.length;
    let hasPixels = false;
    while (at < source.size) {
        const [mark, kind, high = 0, low = 0] = await source.read(at, 4);
        if (mark !== 0xff) return undefined;
        if (kind === END) return hasPixels ? at + 2 : undefined;
        // Only the last 255 of several belongs to what follows.
        if (kind === 0xff) {
            at += 1;
            continue;
        }
        at += 2 + high * 256 + low;
        if (kind !== SCAN) continue;
        // A picture that gets clearer step by step is in several pieces, with segments between them.
        hasPixels = true;
        at = await behindPixels(source, at);
    }
    // One that is cut off has no end. All that is there belongs to it.
    return hasPixels ? source.size : undefined;
}

/** Where the next segment begins behind packed pixels from `at` on. Among these, a 255 has a 0 behind it, or a counter. */
async function behindPixels(source: Source, at: number): Promise<number> {
    const isPixel = (byte: number) => byte === 0 || byte === 0xff || (byte >= 0xd0 && byte <= 0xd7);
    for (;;) {
        const bytes = await source.read(at, PART);
        if (bytes.length < 2) return source.size;
        for (let found = bytes.indexOf(0xff); found >= 0; found = bytes.indexOf(0xff, found + 1)) {
            if (found + 1 < bytes.length && !isPixel(bytes[found + 1])) return at + found;
        }
        // The last byte is read again, together with the one behind it.
        at += bytes.length - 1;
    }
}

async function bareJpeg(source: Source, look: Look): Promise<Edit[]> {
    const edits: Edit[] = [];
    let exifAt = 2;
    for await (const segment of segmentsOf(source)) {
        const { kind, at, length, body } = segment;
        const name = latin(await body.read(0, 12));
        if (kind === JFIF && name.startsWith(NAMES.jfif)) {
            exifAt = at + length;
            // One that is cut short has no small copy, and no program reads it.
            if (body.size < JFIF_SIZE) continue;
            // The last two bytes say how large the small copy is.
            const start = joined([
                await source.read(at, 2),
                integerBytes(JFIF_SIZE + 2, 2),
                await body.read(0, JFIF_SIZE - 2),
                new Uint8Array(2),
            ]);
            edits.push({ at, length, data: start });
        } else if (!isNeeded(kind, name)) edits.push(cut(at, length));
    }
    if (!isPlain(look)) {
        const exif = joined([toBytes(`${NAMES.exif}\0`), smallExif(look)]);
        const head = joined([Uint8Array.of(0xff, EXIF), integerBytes(exif.length + 2, 2)]);
        edits.push({ at: exifAt, length: 0, data: joined([head, exif]) });
    }
    const end = await endOf(source);
    if (end === undefined) throw damaged();
    return [...edits, cut(end, source.size - end)];
}

/** Whether the picture needs a segment: all that say how it is packed, and two that say what its colors are. */
function isNeeded(kind: number, name: string): boolean {
    if (kind === PROFILE) return name.startsWith(NAMES.profile);
    if (kind === ADOBE) return name.startsWith(NAMES.adobe);
    return kind !== COMMENT && !(kind >= 0xe0 && kind <= 0xef);
}
