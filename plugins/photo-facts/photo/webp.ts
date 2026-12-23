// WebP: a row of chunks in a large one, which says at its beginning how long it is.

import { integerAt, integerBytes, joined, latin, toBytes, type Bytes } from "./bytes.ts";
import { cut, damaged, type Edit } from "./edit.ts";
import { exifIn, type Exif } from "./exif.ts";
import type { Found, Look, Size } from "./found.ts";
import { inPhotoshop } from "./iptc.ts";
import { isPlain, smallExif } from "./small-exif.ts";
import { partOf, type Source } from "./source.ts";

interface Chunk {
    readonly name: string;
    /** Where it begins, and how many bytes it has with its name, its length, and the byte that makes this even. */
    readonly at: number;
    readonly length: number;
    readonly body: Source;
}

/** The chunks with the picture, or with one of many that move, and those that say what it is like. */
const PICTURES = ["VP8 ", "VP8L", "ANMF"];
const NEEDED = [...PICTURES, "VP8X", "ALPH", "ANIM", "ICCP"];

/** The chunk that Photoshop writes. */
const PHOTOSHOP = "PSAI";

/** What the first byte of `VP8X` says: that there is EXIF, or XMP. */
const [HAS_EXIF, HAS_XMP] = [0x08, 0x04];

export async function readWebp(source: Source): Promise<Found | undefined> {
    const head = latin(await source.read(0, 12));
    if (!head.startsWith("RIFF") || !head.endsWith("WEBP")) return undefined;
    let size: Size | undefined;
    let profile: Bytes | undefined;
    const exif: Exif[] = [];
    const xmp: Source[] = [];
    const iptc: Source[] = [];
    const unread: Source[] = [];
    let end = 0;
    for await (const { name, at, length, body } of chunksOf(source)) {
        end = at + length;
        size ??= sizeIn(name, await body.read(0, 10));
        if (name === "ICCP") profile = await body.read(0, body.size);
        else if (name === "XMP ") xmp.push(body);
        else if (name === "EXIF") {
            const found = await exifIn(body);
            if (found) exif.push(found);
            else unread.push(body);
        } else if (name === PHOTOSHOP) {
            const found = await inPhotoshop(body);
            iptc.push(...found.iptc);
            unread.push(...found.others);
        }
        // One that goes beyond the end of a damaged file has others in it.
        else if (!NEEDED.includes(name) || end > source.size) unread.push(body);
    }
    return {
        format: "WebP",
        size,
        exif,
        xmp,
        iptc,
        profile,
        texts: [],
        unread,
        behind: end < source.size ? async () => partOf(source, end) : undefined,
        bare: (look) => bareWebp(source, look),
    };
}

async function* chunksOf(source: Source): AsyncGenerator<Chunk> {
    const end = 8 + integerAt(await source.read(4, 4), 0, 4, true);
    for (let at = 12; at + 8 <= end;) {
        const head = await source.read(at, 8);
        if (head.length < 8) return;
        const size = integerAt(head, 4, 4, true);
        const length = 8 + size + (size % 2);
        yield { name: latin(head.subarray(0, 4)), at, length, body: partOf(source, at + 8, size) };
        at += length;
    }
}

/** The size of the picture, in the way of the chunk that says it first. */
function sizeIn(name: string, bytes: Bytes): Size | undefined {
    const number = (at: number, length: number) => integerAt(bytes, at, length, true);
    if (name === "VP8X") return { width: number(4, 3) + 1, height: number(7, 3) + 1 };
    if (name === "VP8 ") return { width: number(6, 2) & 0x3fff, height: number(8, 2) & 0x3fff };
    if (name !== "VP8L") return undefined;
    // 14 bits each, behind a byte that is the sign of this kind.
    const both = number(1, 4);
    return { width: (both & 0x3fff) + 1, height: ((both >>> 14) & 0x3fff) + 1 };
}

async function bareWebp(source: Source, look: Look): Promise<Edit[]> {
    const edits: Edit[] = [];
    const exif = isPlain(look) ? new Uint8Array() : chunkOf("EXIF", smallExif(look));
    let hasPicture = false;
    let end = 12;
    let left = end;
    for await (const { name, at, length, body } of chunksOf(source)) {
        if (name === "VP8X") {
            const [flags] = await body.read(0, 1);
            const other = flags & ~(HAS_EXIF | HAS_XMP);
            edits.push({ at: at + 8, length: 1, data: Uint8Array.of(exif.length ? other | HAS_EXIF : other) });
        }
        if (NEEDED.includes(name)) left += length;
        else edits.push(cut(at, length));
        hasPicture ||= PICTURES.includes(name);
        end = at + length;
    }
    if (!hasPicture || end > source.size) throw damaged();
    const whole = { at: 4, length: 4, data: integerBytes(left + exif.length - 8, 4, true) };
    return [whole, ...edits, { at: end, length: source.size - end, data: exif }];
}

const chunkOf = (name: string, body: Bytes): Bytes =>
    joined([toBytes(name), integerBytes(body.length, 4, true), body, new Uint8Array(body.length % 2)]);
