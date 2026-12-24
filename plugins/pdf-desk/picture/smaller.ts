// Pictures of a PDF with fewer pixels, and packed more tightly.

import { pictureOf, type Picture } from "glint";
import type { Bytes } from "../pdf/bytes.ts";
import type { Drawn } from "../pdf/drawn.ts";
import { unpack } from "../pdf/filters.ts";
import { sourceOfBytes } from "../pdf/source.ts";
import {
    dictWith,
    isName,
    isStream,
    nameOf,
    numberIn,
    numbersIn,
    resolved,
    streamIn,
    streamOf,
} from "../pdf/values.ts";
import type { Dict, Stream, Value } from "../pdf/values.ts";
import { bareJpeg, jpegIn } from "./jpeg.ts";

export interface Wishes {
    /** How many pixels are to be left for each inch on the page. */
    readonly density: number;
    /** How good the pictures are to be, from 0 to 100. */
    readonly quality: number;
}

/** A picture of a PDF as Glint can take it. */
interface Plain {
    readonly picture: Picture;
    readonly width: number;
    readonly height: number;
    /** How many values each pixel has: 1 for grey, 3 for a color. */
    readonly colors: number;
}

/** The most bytes that Glint takes of a picture. */
const MOST_BYTES = 64 << 20;

/** With more of its pixels left than this part, a picture stays as large as it is. It would get blurred for little. */
const WORTH_SCALING = 0.8;

/** A picture is only taken if it has this part of its bytes at most. Each time that it is packed anew, it loses something. */
const WORTH_TAKING = 0.9;

/** How many values a pixel has in the kinds of color that a picture can go through JPEG with. */
const COLORS: Record<string, number> = { DeviceGray: 1, G: 1, CalGray: 1, DeviceRGB: 3, RGB: 3, CalRGB: 3 };

/** The picture in `stream` as `wishes` say, where it is `drawn` as large as this. There is nothing if it isn't worth it. */
export async function smallerPicture(
    stream: Stream,
    drawn: Drawn | undefined,
    { density, quality }: Wishes,
): Promise<Stream | undefined> {
    const plain = await plainIn(stream);
    if (!plain) return undefined;
    const { picture, width, height, colors } = plain;
    const needed = drawn ? (Math.max(drawn.width / width, drawn.height / height) * density) / 72 : 1;
    const size = (pixels: number) => Math.max(1, Math.round(pixels * needed));
    const scaled = needed < WORTH_SCALING ? picture.resize(size(width), size(height)) : picture;
    // One that Glint can't read stays as it is.
    const bytes = await scaled.encode("jpeg", { quality }).catch(() => new Uint8Array());
    const jpeg = await jpegIn(sourceOfBytes(bytes).read);
    if (!jpeg || bytes.length > (await stream.size()) * WORTH_TAKING) return undefined;
    const usual = nameOf(jpeg.components === 1 ? "DeviceGray" : "DeviceRGB");
    const changes = dictWith({
        Width: jpeg.width,
        Height: jpeg.height,
        ColorSpace: jpeg.components === colors ? (stream.dict.get("ColorSpace") ?? null) : usual,
        BitsPerComponent: 8,
        Filter: nameOf("DCTDecode"),
        DecodeParms: null,
        Decode: null,
    });
    return streamOf(new Map([...stream.dict, ...changes]), bytes);
}

/** The picture in `stream`, if it is one that nothing is lost of when its values are taken as grey, or as red, green and blue. */
export async function plainIn(stream: Stream): Promise<Plain | undefined> {
    const { dict } = stream;
    const colors = await colorsIn(dict.get("ColorSpace"));
    if ((colors !== 1 && colors !== 3) || !(await hasPlainValues(dict))) return undefined;
    if ((await stream.size()) > MOST_BYTES) return undefined;
    const { bytes, left } = await unpack(stream);
    if (left.length) {
        const [{ name, options }] = left;
        const jpeg = name === "DCTDecode" ? await jpegIn(sourceOfBytes(bytes).read) : undefined;
        const isMixed = (await numberIn(options, "ColorTransform")) !== 0;
        if (jpeg?.components !== colors || !isMixed) return undefined;
        return { picture: pictureOf(await bareJpeg(bytes)), width: jpeg.width, height: jpeg.height, colors };
    }
    const [width = 0, height = 0] = [await numberIn(dict, "Width"), await numberIn(dict, "Height")];
    const count = width * height;
    const isWhole = (await numberIn(dict, "BitsPerComponent")) === 8 && bytes.length >= count * colors;
    if (!count || !isWhole || count * 4 > MOST_BYTES) return undefined;
    return { picture: pictureOf({ data: fourEach(bytes, count, colors), width, height }), width, height, colors };
}

/** How many values a pixel has, for a kind of color that JPEG and the pixels of a screen know. */
async function colorsIn(space: Value | undefined): Promise<number | undefined> {
    const value = await resolved(space);
    const [kind = null, about] = Array.isArray(value) ? await Promise.all(value.slice(0, 2).map(resolved)) : [value];
    if (!isName(kind)) return undefined;
    // This one is described in a profile.
    if (kind.name === "ICCBased") return about && isStream(about) ? numberIn(about.dict, "N") : undefined;
    return COLORS[kind.name];
}

/** Whether the values of a picture are its colors and nothing else, so that a small change to them does no harm. */
async function hasPlainValues(dict: Dict): Promise<boolean> {
    // With a list as its mask, pixels of a certain color are left out. Next to those of a JPEG there would be a rim.
    if (Array.isArray(await resolved(dict.get("Mask")))) return false;
    // Here the colors are mixed already with those of the ground.
    if ((await streamIn(dict, "SMask"))?.dict.has("Matte")) return false;
    return (await numbersIn(dict, "Decode")).every((value, at) => value === at % 2);
}

/** The pixels as Glint has them: red, green, blue, and how solid each is. */
function fourEach(bytes: Bytes, count: number, colors: number): Bytes {
    const four = new Uint8Array(count * 4).fill(255);
    for (let pixel = 0; pixel < count; pixel += 1) {
        for (let color = 0; color < 3; color += 1) {
            four[pixel * 4 + color] = bytes[pixel * colors + (colors === 1 ? 0 : color)];
        }
    }
    return four;
}
