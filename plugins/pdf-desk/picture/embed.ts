// Pictures as a PDF has them. A JPEG and most PNGs go in as they are, so that nothing of them is lost.

import type { Item } from "glint";
import { gathered, latin, type Bytes } from "../pdf/bytes.ts";
import type { Draft } from "../pdf/draft.ts";
import { deflated, inflated, packed, withoutPngFilters, withPngFilters } from "../pdf/filters.ts";
import { sourceOf, sourceOfBytes, type Source } from "../pdf/source.ts";
import { dictWith, nameOf, streamOf, type Dict, type Ref, type Stream, type Value } from "../pdf/values.ts";
import { say } from "../words.ts";
import { jpegIn } from "./jpeg.ts";
import { pngIn, type Png } from "./png.ts";

/** A picture that is in a draft. */
export interface Embedded {
    readonly ref: Ref;
    /** How many pixels it has, as they are stored. */
    readonly width: number;
    readonly height: number;
    /** How it has to be turned to be upright: from 1 to 8, as in EXIF. */
    readonly orientation: number;
    /** Pixels in an inch, when it says so. */
    readonly density?: number;
}

/** The most pixels of a picture that is unpacked here, or written without any loss. */
const MOST_EXACT = 16 << 20;

/** How much larger a picture without loss may be than a JPEG of it. That of a drawing is smaller, and of a photo far larger. */
const WORTH = 1.5;

/** How good a JPEG is that is made of another kind of picture. */
const QUALITY = 90;

/** What so many values for each pixel are in PDF, and in a profile. */
const SPACES: Record<number, readonly [plain: string, inProfile: string]> = {
    1: ["DeviceGray", "GRAY"],
    3: ["DeviceRGB", "RGB "],
    4: ["DeviceCMYK", "CMYK"],
};

/** Puts the picture in a file into `draft`. */
export async function embed(item: Item, draft: Draft): Promise<Embedded> {
    const source = sourceOf(item);
    const own = (await embedJpeg(source, draft)) ?? (await embedPng(source, draft));
    if (own) return own;
    const { width, height } = await item.picture().size();
    // Where one can see through it, there is the white of the paper.
    const picture = item.picture().on(width, height);
    const jpeg = await picture.encode("jpeg", { quality: QUALITY });
    const png = width * height <= MOST_EXACT ? await picture.encode("png") : undefined;
    const made =
        png && png.length < jpeg.length * WORTH
            ? await embedPng(sourceOfBytes(png), draft)
            : await embedJpeg(sourceOfBytes(jpeg), draft);
    if (!made) throw new Error(say("“{name}” can't be read", { name: item }));
    return made;
}

async function embedJpeg(source: Source, draft: Draft): Promise<Embedded | undefined> {
    const jpeg = await jpegIn(source.read);
    if (!jpeg) return undefined;
    const { width, height, components, isInverted, profile, orientation, density } = jpeg;
    const dict = dictOfImage(width, height, 8, await colorsOf(components, profile, draft));
    dict.set("Filter", nameOf("DCTDecode"));
    if (isInverted) dict.set("Decode", [1, 0, 1, 0, 1, 0, 1, 0]);
    const ref = draft.add({ dict, size: async () => source.size, parts: () => source.parts(0, source.size) });
    return { ref, width, height, orientation, density };
}

async function embedPng(source: Source, draft: Draft): Promise<Embedded | undefined> {
    const png = await pngIn(source.read);
    if (!png || (png.isSeeThrough && png.width * png.height > MOST_EXACT)) return undefined;
    const { width, height, bits, channels, palette, pieces, density } = png;
    const colors = png.isSeeThrough ? channels - 1 : channels;
    const space = await colorsOf(colors, png.profile, draft);
    const dict = dictOfImage(width, height, bits, palette ? indexed(palette) : space);
    dict.set("Filter", nameOf("FlateDecode"));
    // PDF has the filters of PNG for the rows of a picture.
    dict.set("DecodeParms", dictWith({ Predictor: 15, Colors: colors, BitsPerComponent: bits, Columns: width }));
    async function* parts() {
        for (const { at, length } of pieces) yield* source.parts(at, length);
    }
    const size = async () => pieces.reduce((sum, { length }) => sum + length, 0);
    const image = png.isSeeThrough
        ? await withMask(dict, png, inflated(await gathered(parts())), draft)
        : { dict, size, parts };
    return { ref: draft.add(image), width, height, orientation: 1, density };
}

/** The image `dict` for the unpacked `rows` of a PNG that has a value for how solid each pixel is. Those are another image. */
async function withMask(dict: Dict, png: Png, rows: Bytes, draft: Draft): Promise<Stream> {
    const { width, height, bits, channels } = png;
    const bytes = bits / 8;
    const [pixel, colors] = [channels * bytes, (channels - 1) * bytes];
    const plain = withoutPngFilters(rows, width * pixel, pixel);
    const kept = new Uint8Array(width * height * colors);
    const solid = new Uint8Array(width * height * bytes);
    for (let at = 0; at < width * height; at += 1) {
        kept.set(plain.subarray(at * pixel, at * pixel + colors), at * colors);
        solid.set(plain.subarray(at * pixel + colors, (at + 1) * pixel), at * bytes);
    }
    if (solid.some((byte) => byte !== 255)) {
        dict.set("SMask", draft.add(await packed(dictOfImage(width, height, bits, nameOf("DeviceGray")), solid)));
    }
    // The program that wrote it has chosen the best filter for each row, and that is as good without these values.
    const filters = Uint8Array.from({ length: height }, (_, row) => rows[row * (width * pixel + 1)]);
    return streamOf(dict, await deflated(withPngFilters(kept, width * colors, colors, filters)));
}

function dictOfImage(width: number, height: number, bits: number, space: Value): Dict {
    const kind = { Type: nameOf("XObject"), Subtype: nameOf("Image") };
    return dictWith({ ...kind, Width: width, Height: height, BitsPerComponent: bits, ColorSpace: space });
}

const indexed = (palette: Bytes): Value => [nameOf("Indexed"), nameOf("DeviceRGB"), palette.length / 3 - 1, palette];

/** What so many values for each pixel mean: exactly what the profile says, or the usual colors when it is for others. */
async function colorsOf(count: number, profile: Bytes, draft: Draft): Promise<Value> {
    const [plain, inProfile] = SPACES[count];
    if (latin(profile.subarray(16, 20)) !== inProfile) return nameOf(plain);
    const dict = dictWith({ N: count, Alternate: nameOf(plain) });
    return [nameOf("ICCBased"), draft.add(await packed(dict, profile))];
}
