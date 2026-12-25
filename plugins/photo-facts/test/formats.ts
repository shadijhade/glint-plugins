// Makes the files of photos for the tests, with what they say. Their pictures are bytes that nobody could draw.

import { integerBytes, joined, toBytes, type Bytes } from "../photo/bytes.ts";
import { padded } from "./making.ts";

const NOTHING = new Uint8Array();

const bytesOf = (parts: readonly (string | Bytes)[]): Bytes =>
    joined(parts.map((part) => (typeof part === "string" ? toBytes(part) : part)));

/** Packed pixels. In a JPEG, a 255 has a 0 behind it, or a counter from 0xd0 to 0xd7. */
export const PIXELS = Uint8Array.of(0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56, 0xff, 0xd7, 0x78, 0x9a);

export const segment = (kind: number, ...parts: (string | Bytes)[]): Bytes => {
    const body = bytesOf(parts);
    return joined([Uint8Array.of(0xff, kind), integerBytes(body.length + 2, 2), body]);
};

export const exifSegment = (exif: Bytes): Bytes => segment(0xe1, "Exif\0\0", exif);
export const xmpSegment = (xmp: string): Bytes => segment(0xe1, "http://ns.adobe.com/xap/1.0/\0", xmp);
export const iptcSegment = (iptc: Bytes): Bytes => segment(0xed, "Photoshop 3.0\0", iptc);
export const profileSegment = (profile: Bytes, number = 1, count = 1): Bytes =>
    segment(0xe2, "ICC_PROFILE\0", Uint8Array.of(number, count), profile);

/** The segment that most JPEGs begin with, and a small picture in it of `width` times 1. */
export const jfif = (width = 0): Bytes =>
    segment(0xe0, "JFIF\0", Uint8Array.of(1, 1, 1, 0, 72, 0, 72, width, width ? 1 : 0), new Uint8Array(width * 3));

/** What a JPEG needs, whatever it says: how it is packed, its size, and its pixels. */
export const jpegPicture = (width = 6000, height = 4000, pixels = PIXELS): Bytes =>
    joined([
        segment(0xdb, new Uint8Array(65)),
        segment(0xc0, Uint8Array.of(8), integerBytes(height, 2), integerBytes(width, 2), Uint8Array.of(1, 1, 0x11, 0)),
        segment(0xda, Uint8Array.of(1, 1, 0, 0, 63, 0)),
        pixels,
        Uint8Array.of(0xff, 0xd9),
    ]);

export const jpegOf = (segments: readonly Bytes[], picture = jpegPicture(), behind: Bytes = NOTHING): Bytes =>
    joined([Uint8Array.of(0xff, 0xd8), ...segments, picture, behind]);

/** The sum of a chunk (CRC-32), bit by bit as the standard describes it. */
export function sumOf(bytes: Bytes): number {
    let sum = 0xffffffff;
    for (const byte of bytes) {
        sum ^= byte;
        for (let bit = 0; bit < 8; bit += 1) sum = (sum >>> 1) ^ (sum & 1 ? 0xedb88320 : 0);
    }
    return (sum ^ 0xffffffff) >>> 0;
}

export function chunk(name: string, ...parts: (string | Bytes)[]): Bytes {
    const named = bytesOf([name, ...parts]);
    return joined([integerBytes(named.length - 4, 4), named, integerBytes(sumOf(named), 4)]);
}

const PNG = "\x89PNG\r\n\x1a\n";

export const pngOf = (before: readonly Bytes[], after: readonly Bytes[] = [], behind: Bytes = NOTHING): Bytes => {
    const header = chunk("IHDR", integerBytes(640, 4), integerBytes(480, 4), Uint8Array.of(8, 2, 0, 0, 0));
    const pixels = [chunk("IDAT", PIXELS), chunk("IDAT", PIXELS)];
    return joined([toBytes(PNG), header, ...before, ...pixels, ...after, chunk("IEND"), behind]);
};

export function webpChunk(name: string, ...parts: (string | Bytes)[]): Bytes {
    const body = bytesOf(parts);
    return joined([toBytes(name), integerBytes(body.length, 4, true), padded(body, body.length + (body.length % 2))]);
}

/** A WebP of 800 × 600. `flags` are what its first chunk says that there is in the others. */
export const webpOf = (chunks: readonly Bytes[], flags: number, behind: Bytes = NOTHING): Bytes => {
    const head = webpChunk(
        "VP8X",
        Uint8Array.of(flags, 0, 0, 0),
        integerBytes(799, 3, true),
        integerBytes(599, 3, true),
    );
    const body = joined([toBytes("WEBP"), head, webpChunk("VP8 ", PIXELS), ...chunks]);
    return joined([toBytes("RIFF"), integerBytes(body.length, 4, true), body, behind]);
};

export const box = (name: string, ...parts: (string | Bytes)[]): Bytes => {
    const body = bytesOf(parts);
    return joined([integerBytes(body.length + 8, 4), toBytes(name), body]);
};

/** A box that begins with its version, and three bytes that say more in some. */
const fullBox = (name: string, version: number, ...parts: (string | Bytes)[]): Bytes =>
    box(name, Uint8Array.of(version, 0, 0, 0), ...parts);

interface Heic {
    readonly brand?: string;
    readonly exif?: Bytes;
    readonly xmp?: string;
    /** Boxes with what the picture is like, beside its size. */
    readonly properties?: readonly Bytes[];
    /** Whether EXIF is in two pieces. */
    readonly isInPieces?: boolean;
    /** Whether the picture stands behind EXIF and XMP. */
    readonly isPictureLast?: boolean;
    /** What the file says how many bytes EXIF and XMP have, when that isn't true. */
    readonly noteLength?: number;
    /** Whether the numbers of items have four bytes and those of properties two, as in files with very many of them. */
    readonly isLong?: boolean;
    /** Boxes behind all others. */
    readonly behind?: Bytes;
}

/** A HEIC with a picture of 4032 × 3024, and EXIF and XMP as items of their own. */
export function heicOf(heic: Heic): Bytes {
    const { brand = "heic", exif, xmp, properties = [], isInPieces = false, isLong = false, behind } = heic;
    const { isPictureLast = false, noteLength } = heic;
    const items = [
        { kind: "hvc1", more: "", body: PIXELS },
        ...(exif ? [{ kind: "Exif", more: "", body: joined([integerBytes(6, 4), toBytes("Exif\0\0"), exif]) }] : []),
        ...(xmp === undefined ? [] : [{ kind: "mime", more: "application/rdf+xml\0", body: toBytes(xmp) }]),
    ].map((item, at) => ({ ...item, number: at + 1 }));
    const stored = isPictureLast ? items.toReversed() : items;
    const all = [fullBox("ispe", 0, integerBytes(4032, 4), integerBytes(3024, 4)), ...properties];
    const itemNumber = (number: number) => integerBytes(number, isLong ? 4 : 2);
    const infos = items.map(({ kind, more, number }) =>
        fullBox("infe", isLong ? 3 : 2, itemNumber(number), integerBytes(0, 2), kind, "\0", more),
    );
    const uses = all.map((_, at) => integerBytes(at + 1, isLong ? 2 : 1));

    function metaAt(start: number): Bytes {
        let at = start;
        const places = stored.map(({ kind, body, number }) => {
            const lengths = isInPieces && kind === "Exif" ? [20, body.length - 20] : [body.length];
            const pieces = lengths.map((length) => {
                const said = kind === "hvc1" ? length : (noteLength ?? length);
                const piece = joined([integerBytes(at, 4), integerBytes(said, 4)]);
                at += length;
                return piece;
            });
            // What is 0 here says that the places count from the beginning of this file. The newer way has a number more.
            const from = new Uint8Array(isLong ? 4 : 2);
            return joined([itemNumber(number), from, integerBytes(pieces.length, 2), ...pieces]);
        });
        return fullBox(
            "meta",
            0,
            fullBox("hdlr", 0, new Uint8Array(4), "pict", new Uint8Array(13)),
            fullBox("pitm", isLong ? 1 : 0, itemNumber(1)),
            fullBox("iinf", isLong ? 1 : 0, itemNumber(items.length), ...infos),
            // Four bytes for a place, four for a length, and none for a base.
            fullBox("iloc", isLong ? 2 : 0, Uint8Array.of(0x44, 0), itemNumber(items.length), ...places),
            box(
                "iprp",
                box("ipco", ...all),
                // It has one picture with all of these properties.
                box(
                    "ipma",
                    isLong ? Uint8Array.of(1, 0, 0, 1) : new Uint8Array(4),
                    integerBytes(1, 4),
                    itemNumber(1),
                    Uint8Array.of(all.length),
                    ...uses,
                ),
            ),
        );
    }

    const type = box("ftyp", brand, new Uint8Array(4), "mif1", brand);
    const start = type.length + metaAt(0).length + 8;
    return joined([type, metaAt(start), box("mdat", ...stored.map(({ body }) => body)), behind ?? NOTHING]);
}

/** A raw file of a newer Canon: each directory is in a box of its own. */
export function cr3Of(directories: Record<string, Bytes>, xmp: string): Bytes {
    const [canon, adobe] = ["85c0b687820f11e08111f4ce462b6a48", "be7acfcb97a942e89c71999491e3afac"].map((sign) =>
        Uint8Array.from(sign.match(/../g) ?? [], (byte) => parseInt(byte, 16)),
    );
    const own = Object.entries(directories).map(([name, bytes]) => box(name, bytes));
    return joined([
        box("ftyp", "crx ", new Uint8Array(4), "crx isom"),
        box("moov", box("uuid", canon, ...own), box("trak", PIXELS)),
        box("uuid", adobe, xmp),
        box("mdat", PIXELS),
    ]);
}

/** A raw file of Fujifilm: a JPEG, and a list with the size of the raw picture. */
export function rafOf(jpeg: Bytes, width: number, height: number): Bytes {
    const list = joined([
        integerBytes(2, 4),
        ...[integerBytes(0x0100, 2), integerBytes(4, 2), integerBytes(0, 4)],
        ...[integerBytes(0x0111, 2), integerBytes(4, 2), integerBytes(height, 2), integerBytes(width, 2)],
    ]);
    const places = [148, jpeg.length, 148 + jpeg.length, list.length].map((number) => integerBytes(number, 4));
    const head = joined([padded(toBytes("FUJIFILMCCD-RAW 0201FF393102X-T5"), 84), ...places]);
    return joined([padded(head, 148), jpeg, list, PIXELS]);
}
