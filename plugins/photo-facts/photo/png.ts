// PNG: a row of chunks. Each has a name, and behind it a sum of its bytes that has to be right.

import { inflate } from "glint";
import { integerAt, integerBytes, joined, latin, textOf, toBytes, type Bytes } from "./bytes.ts";
import { cut, damaged, inOrder, type Edit } from "./edit.ts";
import { exifIn, type Exif } from "./exif.ts";
import type { Found, Look, Size } from "./found.ts";
import { isPlain, smallExif } from "./small-exif.ts";
import { partOf, type Source } from "./source.ts";

interface Chunk {
    readonly name: string;
    /** Where it begins, and how many bytes it has with its length, its name and its sum. */
    readonly at: number;
    readonly length: number;
    readonly body: Source;
}

/** What is in a chunk with a text, and what that is about. */
interface Text {
    readonly about: string;
    readonly text: Source;
    readonly isPacked: boolean;
}

const SIGNATURE = "\x89PNG\r\n\x1a\n";

/** The chunks that say how the picture looks. All others only say something of it. */
const NEEDED =
    "IHDR PLTE IDAT IEND tRNS cHRM gAMA iCCP sBIT sRGB cICP mDCV cLLI bKGD hIST pHYs sPLT acTL fcTL fdAT CgBI".split(
        " ",
    );

/** What the texts with XMP and with the time of the picture say that they are about. */
const XMP = "XML:com.adobe.xmp";
const CREATED = "Creation Time";

/** What ImageMagick says of EXIF, XMP and IPTC that it writes in a way of its own, as numbers in a text. */
const OWN_WAY = /^Raw profile type (?!icc|icm)/;

/** The longest text that is read. */
const LONGEST = 64 << 10;

export async function readPng(source: Source, isQuick: boolean): Promise<Found | undefined> {
    if (latin(await source.read(0, 8)) !== SIGNATURE) return undefined;
    const { end, ...said } = await saidIn(source, isQuick);
    return {
        ...said,
        format: "PNG",
        iptc: [],
        behind: !isQuick && end < source.size ? async () => partOf(source, end) : undefined,
        bare: (look) => barePng(source, look),
        sealed: (edits) => withSums(source, edits),
    };
}

/** What the chunks say, and where the last of them ends. When it `isQuick`, those before the picture. */
async function saidIn(source: Source, isQuick: boolean) {
    let size: Size | undefined;
    let profile: Bytes | undefined;
    let changed: Date | undefined;
    let created: Source | undefined;
    const exif: Exif[] = [];
    const xmp: Source[] = [];
    const texts: (readonly [string, string])[] = [];
    const unread: Source[] = [];
    let end = 0;
    for await (const { name, at, length, body } of chunksOf(source)) {
        end = at + length;
        // The picture can be in thousands of chunks, and what is said of it is mostly before them.
        if (isQuick && name === "IDAT") break;
        if (name === "IHDR") {
            const header = await body.read(0, 8);
            size = { width: integerAt(header, 0, 4), height: integerAt(header, 4, 4) };
        } else if (name === "iCCP") {
            // Before it there are a name that ends with 0, and a byte that says how it is packed.
            const bytes = await body.read(0, body.size);
            profile = inflated(bytes.subarray(bytes.indexOf(0) + 2));
        } else if (name === "eXIf") {
            const found = await exifIn(body);
            if (found) exif.push(found);
            else unread.push(body);
        } else if (name === "tIME") changed = timeIn(await body.read(0, 7));
        else if (/^(?:tEXt|zTXt|iTXt)$/.test(name)) {
            const { about, text, isPacked } = await textIn(name, body);
            if (about === XMP && !isPacked) xmp.push(text);
            else if (about === XMP || OWN_WAY.test(about)) unread.push(text);
            else if (about === CREATED && !isPacked && !created) created = partOf(text, 0, LONGEST);
            else {
                const bytes = await text.read(0, LONGEST);
                texts.push([about, textOf(isPacked ? inflated(bytes) : bytes)]);
            }
        }
        // One that goes beyond the end of a damaged file has others in it.
        else if (!NEEDED.includes(name) || end > source.size) unread.push(body);
    }
    return { size, exif, xmp, created, changed, profile, texts, unread, end };
}

/** The time that PNG has a place for, as clocks in Greenwich show it: the year in two bytes, and each other part in one. */
function timeIn(bytes: Bytes): Date | undefined {
    const [month, day, hour, minute, second] = bytes.subarray(2);
    const time = new Date(Date.UTC(integerAt(bytes, 0, 2), month - 1, day, hour, minute, second));
    return time.getUTCMonth() === month - 1 ? time : undefined;
}

async function* chunksOf(source: Source): AsyncGenerator<Chunk> {
    for (let at = SIGNATURE.length; ;) {
        const head = await source.read(at, 8);
        if (head.length < 8) return;
        const [size, name] = [integerAt(head, 0, 4), latin(head.subarray(4))];
        yield { name, at, length: size + 12, body: partOf(source, at + 8, size) };
        if (name === "IEND") return;
        at += size + 12;
    }
}

/** The first bytes of what is packed, as many as a long text has. */
const inflated = (bytes: Bytes): Bytes => inflate(bytes, { most: LONGEST }).bytes;

/** Finds the text in a chunk of one of the three kinds that have one. */
async function textIn(kind: string, body: Source): Promise<Text> {
    const bytes = await body.read(0, 1024);
    const aboutEnd = bytes.indexOf(0);
    const about = textOf(bytes);
    const from = (at: number, isPacked: boolean) => ({ about, text: partOf(body, at), isPacked });
    if (kind === "tEXt") return from(aboutEnd + 1, false);
    if (kind === "zTXt") return from(aboutEnd + 2, true);
    // Whether it is packed, and how. Then come its language, and what it is about in that one, which both end with 0.
    const languageEnd = bytes.indexOf(0, aboutEnd + 3);
    return from(bytes.indexOf(0, languageEnd + 1) + 1, bytes[aboutEnd + 1] === 1);
}

async function barePng(source: Source, look: Look): Promise<Edit[]> {
    const edits: Edit[] = [];
    let exif = isPlain(look) ? undefined : chunkOf("eXIf", smallExif(look));
    let [end, last] = [0, ""];
    for await (const { name, at, length } of chunksOf(source)) {
        if (exif && name === "IDAT") {
            edits.push({ at, length: 0, data: exif });
            exif = undefined;
        }
        if (!NEEDED.includes(name)) edits.push(cut(at, length));
        [end, last] = [at + length, name];
    }
    if (last !== "IEND") throw damaged();
    return [...edits, cut(end, source.size - end)];
}

function chunkOf(name: string, body: Bytes): Bytes {
    const named = joined([toBytes(name), body]);
    return joined([integerBytes(body.length, 4), named, integerBytes(sumOf(named), 4)]);
}

/** The `edits`, and the new sums of the chunks that they are in. */
async function withSums(source: Source, edits: readonly Edit[]): Promise<Edit[]> {
    const sums: Edit[] = [];
    let last = "";
    for await (const { name, at, length } of chunksOf(source)) {
        last = name;
        const sumAt = at + length - 4;
        const inside = edits.filter((edit) => edit.at >= at + 8 && edit.at + edit.length <= sumAt);
        if (!inside.length) continue;
        const summed = (await source.read(at + 4, length - 8)).slice();
        for (const { at: from, data } of inOrder(inside)) summed.set(data, from - at - 4);
        sums.push({ at: sumAt, length: 4, data: integerBytes(sumOf(summed), 4) });
    }
    // Where the length of a chunk is wrong, all that comes behind it is, too.
    if (last !== "IEND") throw damaged();
    return [...edits, ...sums];
}

/** What each byte adds to a sum (CRC-32), as the standard of PNG has it. */
const SUMS = Array.from({ length: 256 }, (_, byte) => {
    let sum = byte;
    for (let bit = 0; bit < 8; bit += 1) sum = sum & 1 ? (sum >>> 1) ^ 0xedb88320 : sum >>> 1;
    return sum;
});

const sumOf = (bytes: Bytes): number =>
    (bytes.reduce((sum, byte) => (sum >>> 8) ^ SUMS[(sum ^ byte) & 255], 0xffffffff) ^ 0xffffffff) >>> 0;
