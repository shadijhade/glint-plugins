// Directories of EXIF as not every program writes them: what is to go from a photo goes, and all else stays.

import assert from "node:assert/strict";
import { test } from "node:test";
import { integerBytes, latin, toBytes, type Bytes } from "../photo/bytes.ts";
import { exifSegment, jpegOf } from "./formats.ts";
import { cameraExif, exifOf, HAMBURG, long, short, TAG, text, type Directory } from "./making.ts";
import { factsOf } from "./showing.ts";
import { has, NUMBERS, numbersOf, without } from "./taking.ts";

const TIFF = "C:\\a.tif";

/** Takes the place out of a photo, looks that all else is as it was, and gives the photo as it is then. */
async function withoutPlace(exif: Bytes): Promise<Bytes> {
    const photo = jpegOf([exifSegment(exif)]);
    const { Coordinates, ...facts } = await factsOf(photo);
    assert.equal(Coordinates, "53.54583, 9.96617");
    const left = await without("place", photo);
    assert.deepEqual([left.length, await factsOf(left)], [photo.length, facts]);
    return left;
}

test("what stands right behind the entries stays when nothing says there where the next directory is", async () => {
    const { [TAG.shot]: shot, [TAG.place]: place } = cameraExif();
    // The first value of a directory stands there, or the first directory below it.
    for (const main of [cameraExif(), { [TAG.orientation]: short(1), [TAG.shot]: shot, [TAG.place]: place }]) {
        for (const isLittle of [false, true]) {
            const left = await withoutPlace(exifOf(main, { isLittle, isShort: true, isFirstShort: true }));
            for (const part of numbersOf(isLittle)) assert.ok(!has(left, part));
        }
    }
    // The same in a TIFF with a small picture, which needs the value that stands there.
    const size = { 0x0100: long(8), 0x0101: long(8), 0x0102: short(8, 8, 8) };
    const small = { ...size, [TAG.author]: text("Ana Maria") };
    const left = await without("all", exifOf({ ...small, 0x014a: small }, { isShort: true }), TIFF);
    assert.deepEqual([latin(left).split("\0\x08\0\x08\0\x08").length, has(left, toBytes("Ana"))], [3, false]);
});

test("a directory that says that it has more entries than it does loses the place, too, and nothing else", async () => {
    const few: Directory = { [TAG.model]: text("X5"), [TAG.place]: HAMBURG };
    for (const [main, count] of [
        [cameraExif(), 5],
        [few, 2],
    ] as const) {
        for (const wrong of [count + 1, count + 3, 0xffff]) {
            const exif = exifOf(main);
            exif.set(integerBytes(wrong, 2), 8);
            const left = await withoutPlace(exif);
            for (const part of NUMBERS) assert.ok(!has(left, part), String(wrong));
        }
    }
});
