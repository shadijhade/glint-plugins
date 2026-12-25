// HEIC files in which the notes on a picture have no length: another program has emptied them, or they are the rest.

import assert from "node:assert/strict";
import { test } from "node:test";
import { integerBytes, joined, toBytes } from "../photo/bytes.ts";
import { box, heicOf, PIXELS } from "./formats.ts";
import { cameraExif, exifOf, xmpOf } from "./making.ts";
import { factsOf } from "./showing.ts";
import { has, without } from "./taking.ts";

const HEIC = "C:\\a.heic";

test("the picture stays when another program has emptied a note, and it begins right there", async () => {
    // ExifTool leaves the item of what it takes out, with a length of 0.
    const photo = heicOf({ xmp: "", isPictureLast: true, behind: box("uuid", "credentials") });
    const left = await without("all", photo, HEIC);
    assert.deepEqual(left, heicOf({ xmp: "", isPictureLast: true }));
    assert.deepEqual(await factsOf(left, HEIC), await factsOf(heicOf({}), HEIC));
});

test("a note without a length goes up to what comes next, and only it is emptied", async () => {
    const [exif, xmp] = [exifOf(cameraExif()), xmpOf("<dc:title>Cranes</dc:title>")];
    const facts = await factsOf(heicOf({ exif, xmp }), HEIC);
    for (const isPictureLast of [false, true]) {
        const photo = heicOf({ exif, xmp, isPictureLast, noteLength: 0, behind: box("free", "    ") });
        assert.deepEqual(await factsOf(photo, HEIC), facts);
        const left = await without("all", photo, HEIC);
        assert.deepEqual([left.length, has(left, PIXELS), has(left, box("free", "    "))], [photo.length, true, true]);
        for (const part of ["NIKON", "Cranes"]) assert.ok(!has(left, toBytes(part)), part);
    }
});

test("EXIF still begins as EXIF does when there is no room in it for what stays", async () => {
    // Programs with libavif, such as Pillow, open no AVIF otherwise.
    const nothing = joined([integerBytes(0, 4), exifOf({})]);
    const isSmall = heicOf({ brand: "avif", exif: exifOf({}), xmp: xmpOf("<dc:title>Cranes</dc:title>") });
    const isInPieces = heicOf({ brand: "avif", exif: exifOf(cameraExif()), isInPieces: true });
    for (const photo of [isSmall, isInPieces]) assert.ok(has(await without("all", photo, "C:\\a.avif"), nothing));
});
