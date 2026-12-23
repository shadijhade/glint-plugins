// What is to go from a photo goes from everywhere in the file, also from where few programs write it.

import assert from "node:assert/strict";
import { test } from "node:test";
import { joined, latin, toBytes } from "../photo/bytes.ts";
import { exifSegment, jfif, jpegOf, jpegPicture, segment, xmpSegment } from "./formats.ts";
import { cameraExif, exifOf, HAMBURG, iptcOf, long, raw, TAG, text, xmpOf } from "./making.ts";
import { factsOf } from "./showing.ts";
import { has, NUMBERS, without } from "./taking.ts";

test("all of the place goes when nothing says that its directory is the last, and what follows stays", async () => {
    const title = raw(toBytes("C\0r\0a\0n\0e\0s\0\0\0"), 1);
    for (const place of [{ 1: text("N") }, HAMBURG]) {
        const exif = exifOf(cameraExif({}, { [TAG.place]: place, 0x9c9b: title }), { isShort: true });
        const photo = jpegOf([exifSegment(exif)]);
        const { Coordinates, ...facts } = await factsOf(photo);
        assert.equal(facts.Title, "Cranes");
        const left = await without("place", photo);
        assert.deepEqual(await factsOf(left), facts);
        for (const part of NUMBERS) assert.ok(!has(left, part.slice(-4)));
    }
});

test("bytes that only fill the space before a segment are no damage", async () => {
    const picture = jpegPicture();
    // There can be any number of them before each segment, also before the last one, behind which the pixels are.
    const last = latin(picture).indexOf("\xff\xda");
    const filled = joined([picture.slice(0, last), Uint8Array.of(0xff, 0xff), picture.slice(last)]);
    assert.deepEqual(await without("all", jpegOf([segment(0xfe, "by Ana")], filled)), jpegOf([], filled));
    // What is behind the picture is found then, too.
    const small = jpegOf([exifSegment(exifOf(cameraExif()))], jpegPicture(60, 40));
    const left = await without("place", jpegOf([segment(0xe2, "MPF\0", "II*\0")], filled, small));
    for (const part of NUMBERS) assert.ok(!has(left, part));
});

test("the place goes from what a photo says of others that were put into it", async () => {
    // Photoshop keeps there what each of the pictures says that were placed in this one.
    const pantry = `<xmpMM:Pantry><rdf:Bag><rdf:li rdf:parseType="Resource"><dc:title>Cranes</dc:title>
        <exif:GPSLatitude>53,32.75N</exif:GPSLatitude><photoshop:City>Hamburg</photoshop:City></rdf:li></rdf:Bag>
        </xmpMM:Pantry>`;
    const left = await without("place", jpegOf([xmpSegment(xmpOf(pantry))]));
    assert.ok(["53,32", "Hamburg"].every((part) => !has(left, toBytes(part))) && has(left, toBytes("Cranes")));
});

test("a TIFF loses what its other pages say, too", async () => {
    const size = { 0x0100: long(8), 0x0101: long(8) };
    const xmp = raw(toBytes(xmpOf("<dc:title>Cranes</dc:title>", `exif:GPSLatitude="53,32.75N"`)), 1);
    const iptc = raw(iptcOf([5, "Cranes"], [90, "Hamburg"]), 1);
    // The first page says nothing here, as when a program puts photos into one file.
    const photo = exifOf(size, { next: { ...size, 0x02bc: xmp, 0x8649: iptc } });
    const left = await without("place", photo, "C:\\a.tif");
    assert.ok(["53,32", "Hamburg"].every((part) => !has(left, toBytes(part))) && has(left, toBytes("Cranes")));
    assert.ok(!has(await without("all", photo, "C:\\a.tif"), toBytes("Cranes")));
});

test("the place goes from a second photo that only XMP says is there", async () => {
    // Google's phones put the photo as it was before they blurred it behind the one with a blurred background.
    const list = `<Container:Directory xmlns:Container="http://ns.google.com/photos/1.0/container/"/>`;
    const second = jpegOf([exifSegment(exifOf(cameraExif()))], jpegPicture(60, 40));
    const photo = jpegOf([exifSegment(exifOf(cameraExif())), xmpSegment(xmpOf(list))], undefined, second);
    const left = await without("place", photo);
    for (const part of NUMBERS) assert.ok(!has(left, part));
});
