// Writes for the tests what a photo says of itself: EXIF in both byte orders, XMP, IPTC and color profiles.

import { plugin as pluginOf, type Item } from "glint";
import { startGlint, type FileAbout, type FileData } from "glint/test";
import { integerBytes, joined, toBytes, type Bytes } from "../photo/bytes.ts";

/** The numbers of what the tests write into EXIF. */
export const TAG = {
    description: 0x010e,
    make: 0x010f,
    model: 0x0110,
    orientation: 0x0112,
    software: 0x0131,
    changed: 0x0132,
    author: 0x013b,
    shot: 0x8769,
    place: 0x8825,
    exposure: 0x829a,
    aperture: 0x829d,
    program: 0x8822,
    iso: 0x8827,
    taken: 0x9003,
    digitized: 0x9004,
    zone: 0x9011,
    correction: 0x9204,
    flash: 0x9209,
    focalLength: 0x920a,
    notes: 0x927c,
    comment: 0x9286,
    takenPart: 0x9291,
    colorSpace: 0xa001,
    interoperability: 0xa005,
    focalLengthFull: 0xa405,
    serial: 0xa431,
    lensRange: 0xa432,
    lens: 0xa434,
} as const;

/** A value in EXIF: the number of its type, how many there are, and their bytes in one of the two orders. */
export interface Value {
    readonly type: number;
    readonly count: number;
    /** `at` is where they will stand, if there are more than four. */
    bytes(isLittle: boolean, at: number): Bytes;
}

/** A directory: values, and other directories, by the numbers that say what each is. */
export interface Directory {
    readonly [tag: number]: Value | Directory;
}

export const raw = (bytes: Bytes, type = 7): Value => ({ type, count: bytes.length, bytes: () => bytes });

export const text = (value: string): Value => raw(toBytes(`${value}\0`), 2);

const numbers = (type: number, length: number, count: number, values: readonly number[]): Value => ({
    type,
    count,
    bytes: (isLittle) => joined(values.map((value) => integerBytes(value, length, isLittle))),
});

export const byte = (...values: number[]): Value => numbers(1, 1, values.length, values);
export const short = (...values: number[]): Value => numbers(3, 2, values.length, values);
export const long = (...values: number[]): Value => numbers(4, 4, values.length, values);

/** Numbers that are written as a part of another one: `part([1, 250])`. */
export const part = (...values: [above: number, below: number][]): Value => numbers(5, 4, values.length, values.flat());

/** The same for numbers that can be less than 0. */
export const signedPart = (above: number, below: number): Value =>
    numbers(10, 4, 1, [above < 0 ? above + 2 ** 32 : above, below]);

/** How directories are written. */
interface Writing {
    readonly isLittle?: boolean;
    /** What stands behind the byte order. */
    readonly sign?: number;
    /** Where the first of them can begin. */
    readonly start?: number;
    /** The directory behind the first one. */
    readonly next?: Directory;
    /** Whether those below others end with their last entry, and don't say where the next is, as piexif writes them. */
    readonly isShort?: boolean;
    /** Whether the first one ends like that. */
    readonly isFirstShort?: boolean;
}

/** Writes directories as a camera does: each before its longer values. */
export function exifOf(main: Directory, writing: Writing = {}): Bytes {
    const { isLittle = false, sign = 42, start = 8, next, isShort = false, isFirstShort = false } = writing;
    const number = (value: number, length: number) => integerBytes(value, length, isLittle);
    const pieces: (readonly [at: number, bytes: Bytes])[] = [];
    let end = start;

    function put(directory: Directory, nextAt?: number): number {
        const at = end;
        // They come in the order of their numbers, as they have to in EXIF.
        const tags = Object.keys(directory).map(Number);
        const last = (nextAt === undefined ? isShort : isFirstShort) ? [] : [number(nextAt ?? 0, 4)];
        end += 2 + tags.length * 12 + last.length * 4;
        const rows = tags.map((tag) => {
            const value = directory[tag];
            const { type, count, bytes } = "type" in value ? value : long(put(value));
            const own = bytes(isLittle, end);
            if (own.length <= 4) return joined([number(tag, 2), number(type, 2), number(count, 4), padded(own, 4)]);
            const row = joined([number(tag, 2), number(type, 2), number(count, 4), number(end, 4)]);
            pieces.push([end, own]);
            end += own.length + (own.length % 2);
            return row;
        });
        pieces.push([at, joined([number(tags.length, 2), ...rows, ...last])]);
        return at;
    }

    const nextAt = next ? put(next, 0) : 0;
    const first = put(main, nextAt);
    pieces.push([0, joined([toBytes(isLittle ? "II" : "MM"), number(sign, 2), number(first, 4)])]);
    const all = new Uint8Array(end);
    for (const [at, bytes] of pieces) all.set(bytes, at);
    return all;
}

/** `bytes` with zeros behind them, so that there are `length`. */
export function padded(bytes: Bytes, length: number): Bytes {
    const all = new Uint8Array(length);
    all.set(bytes);
    return all;
}

/** What says where a photo was taken: degrees, minutes and seconds, each with its side of the earth. */
export const placeAt = (
    [latitude, latitudeSide]: [number[], string],
    [longitude, longitudeSide]: [number[], string],
): Directory => ({
    1: text(latitudeSide),
    2: part(...latitude.map((number): [number, number] => [Math.round(number * 100), 100])),
    3: text(longitudeSide),
    4: part(...longitude.map((number): [number, number] => [Math.round(number * 100), 100])),
});

export const HAMBURG = placeAt([[53, 32, 45], "N"], [[9, 57, 58.2], "E"]);

/** What most cameras write, with `shot` and `place` in place of theirs, or beside it. */
export const cameraExif = (shot: Directory = {}, main: Directory = {}): Directory => ({
    [TAG.make]: text("NIKON CORPORATION"),
    [TAG.model]: text("NIKON D850"),
    [TAG.changed]: text("2026:05:03 07:14:09"),
    [TAG.shot]: {
        [TAG.exposure]: part([1, 250]),
        [TAG.aperture]: part([28, 10]),
        [TAG.iso]: short(400),
        [TAG.taken]: text("2026:05:03 07:14:09"),
        [TAG.digitized]: text("2026:05:03 07:14:09"),
        [TAG.lens]: text("NIKKOR Z 24-70mm f/2.8 S"),
        ...shot,
    },
    [TAG.place]: HAMBURG,
    ...main,
});

/** A packet of XMP with these properties. */
export const xmpOf = (elements: string, attributes = ""): string =>
    `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/"
 xmlns:exif="http://ns.adobe.com/exif/1.0/" xmlns:tiff="http://ns.adobe.com/tiff/1.0/"
 xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" xmlns:xmpMM="http://ns.adobe.com/xap/1.0/mm/"
 xmlns:stEvt="http://ns.adobe.com/xap/1.0/sType/ResourceEvent#" ${attributes}>${elements}</rdf:Description>
</rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;

/** IPTC in the block that Photoshop has for it, behind two of other kinds. */
export function iptcOf(...values: [number: number, value: string][]): Bytes {
    const sets = values.map(([number, value]) => {
        const bytes = new TextEncoder().encode(value);
        return joined([Uint8Array.of(0x1c, 2, number), integerBytes(bytes.length, 2), bytes]);
    });
    const others = [photoshopBlock(0x03ed, new Uint8Array(15)), photoshopBlock(0x0425, new Uint8Array(16))];
    return joined([...others, photoshopBlock(0x0404, joined(sets))]);
}

const photoshopBlock = (number: number, body: Bytes): Bytes =>
    joined([
        toBytes("8BIM"),
        integerBytes(number, 2),
        new Uint8Array(2),
        integerBytes(body.length, 4),
        padded(body, body.length + (body.length % 2)),
    ]);

/** A color profile that says nothing but its name, in the older way or in the newer one. */
export function profileOf(called: string, isNew = false): Bytes {
    const wide = joined(Array.from(called, (letter) => integerBytes(letter.charCodeAt(0), 2)));
    const part = isNew
        ? [toBytes("mluc"), integerBytes(0, 4), integerBytes(1, 4), integerBytes(12, 4), toBytes("enUS")].concat([
              integerBytes(wide.length, 4),
              integerBytes(28, 4),
              wide,
          ])
        : [toBytes("desc"), integerBytes(0, 4), integerBytes(called.length + 1, 4), toBytes(`${called}\0`)];
    const body = joined(part);
    // Whose it is comes before its name, as in many of them.
    const list = [toBytes("cprt"), integerBytes(156, 4), integerBytes(8, 4)];
    const name = [toBytes("desc"), integerBytes(164, 4), integerBytes(body.length, 4)];
    return joined([new Uint8Array(128), integerBytes(2, 4), ...list, ...name, toBytes("text\0\0\0\0"), body]);
}

/** `data` as PNG packs it. */
export async function packed(data: string | Bytes): Promise<Bytes> {
    const stream = new Blob([data]).stream().pipeThrough(new CompressionStream("deflate"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Has `work` run as the function of a command that gets these files. */
export async function withItems<Result>(
    files: Record<string, FileData | FileAbout>,
    work: (items: Item[]) => Promise<Result>,
): Promise<Result> {
    const results: Result[] = [];
    const plugin = pluginOf({ commands: { work: async ({ items }) => void results.push(await work(items)) } });
    const manifest = { commands: [{ label: "Work", call: "work" }], may: [{ read: "chosen" }] };
    const glint = await startGlint({ plugin, manifest, files });
    await glint.run("Work", ...Object.keys(files));
    return results[0];
}
