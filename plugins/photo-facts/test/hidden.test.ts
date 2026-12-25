// What is to go from a photo goes from everywhere in the file, also from where few programs write it.

import assert from "node:assert/strict";
import { test } from "node:test";
import { integerBytes, joined, latin, toBytes } from "../photo/bytes.ts";
import { exifSegment, jfif, jpegOf, jpegPicture, segment, xmpSegment } from "./formats.ts";
import { cameraExif, exifOf, HAMBURG, iptcOf, long, raw, TAG, text, xmpOf } from "./making.ts";
import { factsOf } from "./showing.ts";
import { has, NUMBERS, numbersOf, without } from "./taking.ts";

const TIFF = "C:\\a.tif";

/** What each page of a TIFF says at least: how large its picture is. */
const SIZE = { 0x0100: long(8), 0x0101: long(8) };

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

test("the place goes where drones have their own names for it, too", async () => {
    const own = [
        `xmlns:drone-dji="http://www.dji.com/drone-dji/1.0/" drone-dji:GpsLongtitude="+9.96617"`,
        `drone-dji:LRFTargetLat="53.54583" drone-dji:AbsoluteAltitude="+61.20" drone-dji:GimbalYawDegree="+12.30"`,
        `xmlns:drone-skydio="https://www.skydio.com/drone-skydio/1.0/" drone-skydio:Latitude="53.54583"`,
    ];
    const left = latin(await without("place", jpegOf([xmpSegment(xmpOf("", own.join(" ")))])));
    assert.doesNotMatch(left, /9\.96617|53\.54583|61\.20/);
    assert.ok(left.includes('drone-dji:GimbalYawDegree="+12.30"'));
});

test("a TIFF loses what its other pages say, too", async () => {
    const xmp = raw(toBytes(xmpOf("<dc:title>Cranes</dc:title>", `exif:GPSLatitude="53,32.75N"`)), 1);
    const iptc = raw(iptcOf([5, "Cranes"], [90, "Hamburg"]), 1);
    // The first page says nothing here, as when a program puts photos into one file.
    const photo = exifOf(SIZE, { next: { ...SIZE, 0x02bc: xmp, 0x8649: iptc } });
    const left = await without("place", photo, TIFF);
    assert.ok(["53,32", "Hamburg"].every((part) => !has(left, toBytes(part))) && has(left, toBytes("Cranes")));
    assert.ok(!has(await without("all", photo, TIFF), toBytes("Cranes")));
});

test("EXIF of another page goes from where the program meant that wrote it", async () => {
    const second = { ...SIZE, [TAG.shot]: { [TAG.serial]: text("SN-12345") }, [TAG.place]: HAMBURG };
    // Windows can leave room for more in each directory.
    const roomy = { ...second, [TAG.place]: { ...HAMBURG, 0xea1c: raw(new Uint8Array(76)) } };
    // Pillow puts whole files behind each other, and where EXIF is counts in each from its own beginning. The first of
    // them ends here with where the next page is.
    const [one, other] = [SIZE, second].map((page) => exifOf(page, { isLittle: true }));
    one.set(integerBytes(one.length + 8, 4, true), one.length - 4);
    const [whole, withRoom] = [second, roomy].map((next) => exifOf(SIZE, { isLittle: true, next }));
    for (const photo of [whole, withRoom, joined([one, other])]) {
        const { Coordinates, ...facts } = await factsOf(photo, TIFF);
        assert.deepEqual([Coordinates, facts["Serial number"]], ["53.54583, 9.96617", "SN-12345"]);
        const [place, all] = [await without("place", photo, TIFF), await without("all", photo, TIFF)];
        assert.deepEqual(await factsOf(place, TIFF), facts);
        for (const part of numbersOf(true)) assert.ok(!has(place, part) && !has(all, part));
        assert.ok(!has(all, toBytes("SN-12345")));
    }
});

test("a picture stays where another page says that its EXIF is", async () => {
    const photoAt = (start: number) => {
        // These pixels are the same bytes as a place would be.
        const pixels = exifOf(HAMBURG, { start }).slice(start);
        const next = { ...SIZE, [TAG.author]: text("Ana"), [TAG.place]: long(start) };
        const pages = exifOf({ ...SIZE, 0x0111: long(start), 0x0117: long(pixels.length) }, { next });
        return { pages, pixels };
    };
    const { pages, pixels } = photoAt(photoAt(8).pages.length);
    const photo = joined([pages, pixels]);
    const { Author, Coordinates } = await factsOf(photo, TIFF);
    assert.deepEqual([Author, Coordinates], ["Ana", undefined]);
    const left = await without("all", photo, TIFF);
    assert.deepEqual([left.slice(-pixels.length), has(left, toBytes("Ana"))], [pixels, false]);
});

test("the place goes from a second photo that only XMP says is there", async () => {
    // Google's phones put the photo as it was before they blurred it behind the one with a blurred background.
    const list = `<Container:Directory xmlns:Container="http://ns.google.com/photos/1.0/container/"/>`;
    const second = jpegOf([exifSegment(exifOf(cameraExif()))], jpegPicture(60, 40));
    const photo = jpegOf([exifSegment(exifOf(cameraExif())), xmpSegment(xmpOf(list))], undefined, second);
    const left = await without("place", photo);
    for (const part of NUMBERS) assert.ok(!has(left, part));
});
