// What is in a PNG. PDF has the same way of packing pictures, so most of them can stand in one as they are.

import { integerAt, latin, type Bytes } from "../pdf/bytes.ts";
import { inflated } from "../pdf/filters.ts";

/** A part of a PNG: what it is called, and where its bytes are. */
interface Chunk {
    readonly name: string;
    readonly at: number;
    readonly length: number;
}

export interface Png {
    readonly width: number;
    readonly height: number;
    readonly bits: number;
    /** How many values each pixel has: 1 for grey or a color of the palette, 3 for a color, and one more for how solid it is. */
    readonly channels: number;
    readonly isSeeThrough: boolean;
    /** The colors that the values of a pixel stand for: three bytes each. */
    readonly palette?: Bytes;
    /** What its colors are exactly (ICC). It is empty when it doesn't say it. */
    readonly profile: Bytes;
    /** Pixels in an inch. */
    readonly density?: number;
    /** Where the packed picture is. All pieces together are one stream. */
    readonly pieces: readonly { readonly at: number; readonly length: number }[];
}

const SIGNATURE = "\x89PNG\r\n\x1a\n";

/** How many values a pixel has in each kind of color, and how many bits each of them can have. */
const KINDS: Record<number, { readonly channels: number; readonly depths: readonly number[] }> = {
    0: { channels: 1, depths: [1, 2, 4, 8, 16] },
    2: { channels: 3, depths: [8, 16] },
    3: { channels: 1, depths: [1, 2, 4, 8] },
    4: { channels: 2, depths: [8, 16] },
    6: { channels: 4, depths: [8, 16] },
};

const INCHES_IN_METER = 39.3701;

/**
 * Reads what a PNG says before its picture, and where that is. There is nothing when this is no PNG, or one that PDF
 * can't have as it is: one that shows more and more of itself while it loads, where one color stands for nothing, whose
 * end is missing, or that says what no PNG can.
 */
export async function pngIn(read: (at: number, length: number) => Promise<Bytes>): Promise<Png | undefined> {
    if (latin(await read(0, 8)) !== SIGNATURE) return undefined;
    const header = await read(16, 13);
    const [width, height] = [integerAt(header, 0, 4), integerAt(header, 4, 4)];
    const [bits, color, packing, filters, interlaced] = header.subarray(8);
    const kind = KINDS[color];
    if (!width || !height || !kind?.depths.includes(bits) || packing || filters || interlaced) return undefined;
    const chunks: Chunk[] = [];
    for await (const chunk of chunksOf(read)) chunks.push(chunk);
    const has = (name: string) => chunks.find((chunk) => chunk.name === name);
    const bytesOf = async (name: string) => {
        const chunk = has(name);
        return chunk && read(chunk.at, chunk.length);
    };
    const pieces = chunks.filter(({ name }) => name === "IDAT");
    const palette = color === 3 ? await bytesOf("PLTE") : undefined;
    if (has("tRNS") || !has("IEND") || !pieces.length || (color === 3 && !isPalette(palette))) return undefined;
    const physical = await bytesOf("pHYs");
    const profile = (await bytesOf("iCCP")) ?? new Uint8Array();
    return {
        width,
        height,
        bits,
        channels: kind.channels,
        isSeeThrough: color >= 4,
        palette,
        // Before it there are a name that ends with 0, and a byte that says how it is packed.
        profile: inflated(profile.subarray(profile.indexOf(0) + 2)),
        density: physical?.[8] === 1 ? integerAt(physical, 0, 4) / INCHES_IN_METER : undefined,
        pieces,
    };
}

/** Whether these are the colors of a palette: from 1 to 256 of them, with three bytes each. */
const isPalette = (bytes: Bytes = new Uint8Array()) =>
    bytes.length > 0 && bytes.length <= 768 && bytes.length % 3 === 0;

async function* chunksOf(read: (at: number, length: number) => Promise<Bytes>): AsyncGenerator<Chunk> {
    for (let at = SIGNATURE.length; ;) {
        const head = await read(at, 8);
        if (head.length < 8) return;
        const [length, name] = [integerAt(head, 0, 4), latin(head.subarray(4))];
        yield { name, at: at + 8, length };
        // Behind each there are four bytes with its sum.
        at += length + 12;
    }
}
