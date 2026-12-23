// IPTC: what agencies wrote into their photos before there was XMP. Many programs still write both.

import { integerAt, latin, textOf } from "./bytes.ts";
import { partOf, type Source } from "./source.ts";

/** Something that IPTC says. */
export interface Dataset {
    readonly number: number;
    /** What XMP calls the same. */
    readonly name: string;
    readonly text: string;
    /** Where it stands in the file, and how many bytes it has. */
    readonly at: number;
    readonly length: number;
}

/** The names that XMP has for what IPTC has numbers for. A day and its time are two there, and one in XMP. */
const NAMES: Record<number, string> = {
    5: "dc:title",
    7: "EditStatus",
    10: "photoshop:Urgency",
    15: "photoshop:Category",
    20: "photoshop:SupplementalCategories",
    25: "dc:subject",
    26: "Iptc4xmpExt:LocationCode",
    27: "Iptc4xmpExt:LocationName",
    40: "photoshop:Instructions",
    55: "photoshop:DateCreated",
    60: "photoshop:DateCreated",
    62: "exif:DateTimeDigitized",
    63: "exif:DateTimeDigitized",
    65: "xmp:CreatorTool",
    80: "dc:creator",
    85: "photoshop:AuthorsPosition",
    90: "photoshop:City",
    92: "Iptc4xmpCore:Location",
    95: "photoshop:State",
    100: "Iptc4xmpCore:CountryCode",
    101: "photoshop:Country",
    103: "photoshop:TransmissionReference",
    105: "photoshop:Headline",
    110: "photoshop:Credit",
    115: "photoshop:Source",
    116: "dc:rights",
    118: "Contact",
    120: "dc:description",
    122: "photoshop:CaptionWriter",
};

/** The most of it that is read. */
const MOST = 1 << 20;

/** The number that Photoshop has for IPTC among the blocks of its own. */
const IPTC_BLOCK = 0x0404;

export async function datasetsIn(source: Source): Promise<Dataset[]> {
    const bytes = await source.read(0, MOST);
    const found: Dataset[] = [];
    // Each has five bytes before its value: a sign, the kind of record, the number, and the length.
    for (let at = 0; bytes[at] === 0x1c;) {
        const [record, number] = bytes.subarray(at + 1);
        const length = integerAt(bytes, at + 3, 2);
        const value = bytes.subarray(at + 5, at + 5 + length);
        const [name, text] = [NAMES[number] ?? `IPTC ${number}`, textOf(value)];
        // The first record is only about how the texts are written.
        if (record === 2 && text) found.push({ number, name, text, at: source.start + at + 5, length: value.length });
        at += 5 + length;
    }
    return found;
}

/** What Photoshop writes, in blocks with a number each: IPTC is in one of them, and all others are for itself. */
export async function inPhotoshop(source: Source): Promise<{ iptc: Source[]; others: Source[] }> {
    const iptc: Source[] = [];
    const others: Source[] = [];
    for (let at = 0; latin(await source.read(at, 4)) === "8BIM";) {
        const [high, low, named = 0] = await source.read(at + 4, 3);
        // The name and the value begin at even places.
        const sizeAt = at + 6 + ((named + 2) & ~1);
        const size = integerAt(await source.read(sizeAt, 4), 0, 4);
        (high * 256 + low === IPTC_BLOCK ? iptc : others).push(partOf(source, sizeAt + 4, size));
        at = sizeAt + 4 + ((size + 1) & ~1);
    }
    return { iptc, others };
}
