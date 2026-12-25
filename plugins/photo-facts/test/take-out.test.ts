import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint, type FileAbout, type FileData } from "glint/test";
import plugin from "../main.ts";
import { integerBytes, joined, latin, toBytes, type Bytes } from "../photo/bytes.ts";
import manifest from "../plugin.json" with { type: "json" };
import { box, chunk, exifSegment, heicOf, iptcSegment, jfif, jpegOf, jpegPicture, pngOf } from "./formats.ts";
import { profileSegment, rafOf, segment, webpChunk, webpOf, xmpSegment } from "./formats.ts";
import { cameraExif, exifOf, iptcOf, packed, profileOf, raw, short, TAG, text, xmpOf } from "./making.ts";
import { PILLOW_AVIF, PILLOW_JPEG, PILLOW_PNG, PILLOW_TIFF, PILLOW_WEBP, WINDOWS_HEIC } from "./others.ts";
import { factsOf, PHOTO } from "./showing.ts";
import { has, NUMBERS, without } from "./taking.ts";

const start = (files: Record<string, FileData | FileAbout>) => startGlint({ plugin, manifest, files });

const PLACE_IN_XMP = `exif:GPSLatitude="53,32.75N" exif:GPSLongitude="9,57.97E" photoshop:City="Hamburg"`;

test("only the place goes, and all else stays where it is", async () => {
    const exif = exifOf(cameraExif({ [TAG.notes]: raw(toBytes("notes")) }));
    const shown = `<Iptc4xmpExt:LocationShown rdf:parseType="Resource"><Iptc4xmpExt:City>Hamburg</Iptc4xmpExt:City>
        <Iptc4xmpExt:LocationName>Pier 7</Iptc4xmpExt:LocationName></Iptc4xmpExt:LocationShown>`;
    const location = "<Iptc4xmpCore:Location>Pier 7</Iptc4xmpCore:Location>";
    const xmp = xmpOf(`<dc:title>Cranes</dc:title>${location}${shown}`, PLACE_IN_XMP);
    const iptc = iptcOf([5, "Cranes"], [90, "Hamburg"], [92, "Pier 7"], [101, "Germany"]);
    const segments = [jfif(4), exifSegment(exif), iptcSegment(iptc), xmpSegment(xmp), segment(0xfe, "by Ana")];
    const photo = jpegOf(segments);
    const { Coordinates, City, Country, Location, ...others } = await factsOf(photo);
    assert.deepEqual([Coordinates, City, Country, Location], ["53.54583, 9.96617", "Hamburg", "Germany", "Pier 7"]);
    const left = await without("place", photo);
    const { "Location shown, city": city, "Location shown, location name": name, ...rest } = others;
    assert.deepEqual([city, name, await factsOf(left)], ["Hamburg", "Pier 7", rest]);
    assert.equal(left.length, photo.length);
    for (const part of [...NUMBERS, ...["Hamburg", "Germany", "Pier 7", "53,32"].map(toBytes)])
        assert.ok(!has(left, part));
    // The segments with EXIF, IPTC and XMP begin and end where they did, and nothing outside of them is another.
    const [from, to] = [2 + segments[0].length, photo.length - jpegPicture().length - segments[4].length];
    assert.deepEqual([left.slice(0, from), left.slice(to)], [photo.slice(0, from), photo.slice(to)]);
});

test("the place goes from each EXIF in a file, and from XMP that is in several segments", async () => {
    // The place of the second piece is a number that looks like the beginning of an element.
    const SIZE = 0x3c00;
    const title = `<dc:title>${"Cranes ".repeat(SIZE)}`.slice(0, SIZE - 11) + "</dc:title>";
    const xmp = `${title}<exif:GPSLatitude>53,32.75N</exif:GPSLatitude><exif:GPSLongitude>9,57.97E</exif:GPSLongitude>`;
    const pieces = [0, SIZE].map((at) => {
        const numbers = [integerBytes(xmp.length, 4), integerBytes(at, 4)];
        return segment(
            0xe1,
            "http://ns.adobe.com/xmp/extension/\0",
            "0".repeat(32),
            ...numbers,
            xmp.slice(at, at + SIZE),
        );
    });
    assert.equal((await factsOf(jpegOf(pieces))).Coordinates, "53.54583, 9.96617");
    const photo = jpegOf([
        exifSegment(exifOf({ [TAG.author]: text("Ana") })),
        exifSegment(exifOf(cameraExif())),
        ...pieces,
    ]);
    const left = await without("place", photo);
    assert.equal(left.length, photo.length);
    for (const part of [...NUMBERS, toBytes("53,32")]) assert.ok(has(photo, part) && !has(left, part));
});

test("everything goes but the picture, what turns it upright, and its colors", async () => {
    const picture = joined([segment(0xee, "Adobe\0\x64\0\0\0\0\x01"), jpegPicture()]);
    const colors = profileSegment(profileOf("Display P3"));
    const said = [
        iptcSegment(iptcOf([5, "Cranes"])),
        xmpSegment(xmpOf("")),
        segment(0xfe, "by Ana"),
        segment(0xe5, "more"),
        segment(0xe0, "JFXX\0\x10", jpegPicture(60, 40)),
    ];
    const exif = exifSegment(exifOf(cameraExif({}, { [TAG.orientation]: short(6) })));
    const upright = exifSegment(exifOf({ [TAG.orientation]: short(6) }));
    const behind = joined([Uint8Array.of(0xff, 0xd8), exif, jpegPicture(60, 40)]);
    assert.deepEqual(
        await without("all", jpegOf([jfif(5), exif, ...said, colors], picture, behind)),
        jpegOf([jfif(), upright, colors], picture),
    );
    // A photo that stands upright in the file needs no EXIF at all.
    assert.deepEqual(await without("all", jpegOf([exifSegment(exifOf(cameraExif()))], picture)), jpegOf([], picture));
});

test("a photo in the colors of Adobe RGB still says so", async () => {
    const adobe = {
        [TAG.colorSpace]: short(65535),
        [TAG.interoperability]: { 1: text("R03"), 2: raw(toBytes("0100")) },
    };
    const photo = jpegOf([jfif(), exifSegment(exifOf(cameraExif(adobe, { [TAG.orientation]: short(1) })))]);
    const left = exifOf({ [TAG.orientation]: short(1), [TAG.shot]: adobe });
    assert.deepEqual(await without("all", photo), jpegOf([jfif(), exifSegment(left)]));
    assert.equal((await factsOf(jpegOf([jfif(), exifSegment(left)]))).Colors, "Adobe RGB");
});

test("a picture that gets clearer step by step stays whole", async () => {
    const steps = joined([segment(0xc4, new Uint8Array(300)), segment(0xda, "scan"), Uint8Array.of(9, 0xff, 0, 9)]);
    // There can be more than one 255 before what says that a picture ends.
    const picture = joined([jpegPicture().slice(0, -2), steps, steps, Uint8Array.of(0xff, 0xff, 0xd9)]);
    const comment = segment(0xfe, "by Ana");
    assert.deepEqual(await without("all", jpegOf([comment], picture, toBytes("more"))), jpegOf([], picture));
    // One that is cut off is kept as far as it goes.
    const cutOff = picture.slice(0, -7);
    assert.deepEqual(await without("all", jpegOf([comment], cutOff)), jpegOf([], cutOff));
});

test("a large picture stays whole, wherever its end is", async () => {
    // A file is read by the megabyte. Here the sign that a picture ends stands before, across and behind such a border.
    for (const length of [-2, -1, 0]) {
        const picture = jpegPicture(6000, 4000, new Uint8Array((1 << 20) + length));
        const photo = jpegOf([segment(0xfe, "by Ana")], picture, toBytes("something else"));
        assert.deepEqual(await without("all", photo), jpegOf([], picture), String(length));
    }
});

test("in a PNG the other chunks stay byte for byte, and new sums are right", async () => {
    const kept = [chunk("gAMA", "\0\0\xb1\x8f"), chunk("pHYs", "\0\0\x0b\x13\0\0\x0b\x13\x01")];
    const exif = exifOf(cameraExif({}, { [TAG.orientation]: short(8) }));
    const texts = [chunk("tEXt", "Author\0Ana"), chunk("iTXt", "XML:com.adobe.xmp\0\0\0\0\0", xmpOf("", PLACE_IN_XMP))];
    const changed = chunk("tIME", "\x07\xea\x05\x03\x07\x0e\x09");
    const photo = pngOf([kept[0], ...texts, chunk("eXIf", exif), kept[1]], [changed], toBytes("more"));
    const upright = chunk("eXIf", exifOf({ [TAG.orientation]: short(8) }));
    assert.deepEqual(await without("all", photo, "C:\\a.png"), pngOf([...kept, upright]));
    const left = await without("place", photo, "C:\\a.png");
    assert.equal(left.length, photo.length);
    assert.equal(latin(left).split("IDAT").length, 3);
    for (const [name, sum] of sumsIn(left)) assert.equal(chunk(name[0], name[1]).slice(-4).join(), sum.join(), name[0]);
    const { Coordinates, City, Author, Camera } = await factsOf(left, "C:\\a.png");
    assert.deepEqual([Coordinates, City, Author, Camera], [undefined, undefined, "Ana", "NIKON D850"]);
});

/** The names, the bodies and the sums of all chunks of a PNG. */
function sumsIn(png: Bytes): [[string, Bytes], Bytes][] {
    const view = new DataView(png.buffer, png.byteOffset);
    const found: [[string, Bytes], Bytes][] = [];
    for (let at = 8; at + 12 <= png.length && latin(png.slice(at + 4, at + 8)) !== "more";) {
        const end = at + 8 + view.getUint32(at);
        if (end > png.length) break;
        found.push([[latin(png.slice(at + 4, at + 8)), png.slice(at + 8, end)], png.slice(end, end + 4)]);
        at = end + 4;
    }
    return found;
}

test("a WebP says how long it is then, and which chunks it has", async () => {
    const [exif, xmp] = [exifOf(cameraExif({}, { [TAG.orientation]: short(3) })), xmpOf("", PLACE_IN_XMP)];
    const colors = webpChunk("ICCP", profileOf("Display P3"));
    const photo = webpOf(
        [colors, webpChunk("EXIF", exif), webpChunk("XMP ", xmp), webpChunk("more", "odd")],
        0x2c,
        toBytes("something else"),
    );
    const upright = webpChunk("EXIF", exifOf({ [TAG.orientation]: short(3) }));
    assert.deepEqual(await without("all", photo, "C:\\a.webp"), webpOf([colors, upright], 0x28));
    const plain = webpOf([webpChunk("EXIF", exifOf(cameraExif())), webpChunk("XMP ", xmp)], 0x0c);
    assert.deepEqual(await without("all", plain, "C:\\a.webp"), webpOf([], 0));
    const left = await without("place", photo, "C:\\a.webp");
    assert.equal(left.length, photo.length);
    for (const part of [...NUMBERS, ...["Hamburg", "53,32"].map(toBytes)]) assert.ok(!has(left, part));
});

test("in a HEIC nothing is moved, and what says something is empty", async () => {
    const [exif, xmp] = [exifOf(cameraExif({}, { [TAG.orientation]: short(6) })), xmpOf("", PLACE_IN_XMP)];
    const video = box("mpvd", box("ftyp", "mp42"), "a video");
    const photo = heicOf({ exif, xmp, behind: joined([video, box("free", "    "), video]) });
    const left = await without("all", photo, "C:\\a.heic");
    // The boxes that say where all is, and the pixels, are before EXIF and XMP here. Only the last box can be cut off.
    const notes = latin(photo).indexOf("Exif\0\0MM") - 4;
    assert.deepEqual(left.slice(0, notes), photo.slice(0, notes));
    assert.equal(left.length, photo.length - video.length);
    for (const part of ["a video", "NIKON", "Hamburg", "GPS"]) assert.ok(!has(left, toBytes(part)), part);
    const facts = await factsOf(left, "C:\\a.heic");
    assert.deepEqual(facts, {
        Format: "HEIC",
        Pixels: "4032 × 3024",
        Megapixels: { number: 12.2 },
        Stored: "On its side",
    });
    const place = await without("place", photo, "C:\\a.heic");
    assert.equal(place.length, photo.length);
    assert.ok(NUMBERS.every((part) => !has(place, part)) && has(place, toBytes("NIKON")));
    // A box without a length goes on to the end of the file.
    const open = heicOf({ exif, xmp });
    open.set(new Uint8Array(4), latin(open).indexOf("mdat") - 4);
    assert.ok(!has(await without("all", open, "C:\\a.heic"), toBytes("NIKON")));
});

test("parts that can't be read here are said, and go only with everything", async () => {
    const exif = exifOf(cameraExif());
    const packedXmp = chunk("iTXt", "XML:com.adobe.xmp\0\x01\0\0\0", await packed(xmpOf("", PLACE_IN_XMP)));
    const photos = {
        // EXIF in two pieces, and a box of a program.
        "C:\\a.heic": heicOf({ exif, isInPieces: true }),
        "C:\\b.heic": heicOf({ behind: joined([box("uuid", "credentials"), box("free")]) }),
        // Packed XMP, EXIF in the way of ImageMagick, and layers that Fireworks has left.
        "C:\\a.png": pngOf([packedXmp]),
        "C:\\b.png": pngOf([chunk("zTXt", "Raw profile type exif\0\0", await packed("exif 60 4d4d002a"))]),
        "C:\\c.png": pngOf([], [chunk("mkBT", "layers")]),
        "C:\\a.jpg": jpegOf([jfif(), segment(0xeb, "JP", "credentials")]),
        "C:\\a.webp": webpOf([webpChunk("C2PA", "credentials")], 0),
    };
    for (const [path, bytes] of Object.entries(photos)) {
        const page = await (await start({ [path]: bytes })).run("Take out facts…", path);
        assert.deepEqual([page.texts, page.buttons], [[], ["Save 1 copy", "Change 1 file"]], path);
        await page.fill("way", "place");
        assert.equal(page.texts[0], "1 photo has parts that can't be read here. They go with everything", path);
        const { "Parts that can't be read here": unread, ...facts } = await factsOf(bytes, path);
        assert.ok(unread, path);
        assert.deepEqual(await factsOf(await without("all", bytes, path), path), facts, path);
    }
});

test("Photoshop's own words lose the place in a WebP, too", async () => {
    const photo = webpOf([webpChunk("PSAI", iptcOf([5, "Cranes"], [90, "Hamburg"]))], 0);
    const { City, ...facts } = await factsOf(photo, "C:\\a.webp");
    assert.equal(City, "Hamburg");
    assert.deepEqual(await factsOf(await without("place", photo, "C:\\a.webp"), "C:\\a.webp"), facts);
    assert.deepEqual(await without("all", photo, "C:\\a.webp"), webpOf([], 0));
});

test("photos that other programs wrote say nothing any more, and are otherwise the same", async () => {
    const photos = {
        "C:\\a.jpg": PILLOW_JPEG,
        "C:\\a.png": PILLOW_PNG,
        "C:\\a.webp": PILLOW_WEBP,
        "C:\\a.avif": PILLOW_AVIF,
        "C:\\a.tif": PILLOW_TIFF,
        "C:\\a.heic": WINDOWS_HEIC,
    };
    for (const [path, bytes] of Object.entries(photos)) {
        const { Format, Pixels, Stored } = await factsOf(bytes, path);
        // How large a picture is printed stays only where the format itself says it.
        const { Density, ...facts } = await factsOf(await without("all", bytes, path), path);
        assert.deepEqual(facts, { Format, Pixels, ...(Stored && { Stored }) }, path);
    }
});

test("a raw file can only lose the place, and says so", async () => {
    const nef = exifOf(cameraExif({}, { 0x0106: short(32803) }), { isLittle: true });
    const raf = rafOf(jpegOf([exifSegment(exifOf(cameraExif()))]), 60, 40);
    const glint = await start({ "C:\\a.nef": nef, "C:\\b.raf": raf });
    const page = await glint.run("Take out facts…", "C:\\a.nef", "C:\\b.raf");
    assert.deepEqual(page.buttons, ["Save 2 copies", "Change 2 files"]);
    await page.fill("way", "all");
    assert.deepEqual(page.texts, ["2 raw photos can only lose the place", "There is nothing to take out"]);
    await assert.rejects(page.press("Change 0 files"), /can't be pressed/);
    await page.fill("way", "place");
    await page.press("Change 2 files");
    for (const [path, before] of Object.entries({ "C:\\a.nef": nef, "C:\\b.raf": raf })) {
        const after = new Uint8Array(glint.bytes(path));
        const { Coordinates, ...facts } = await factsOf(before, path);
        assert.deepEqual([after.length, await factsOf(after, path)], [before.length, facts], path);
    }
});

test("the page shows what photos say, and what of it goes", async () => {
    const files = {
        "C:\\a.jpg": jpegOf([exifSegment(exifOf(cameraExif()))]),
        "C:\\b.jpg": jpegOf([segment(0xfe, "by Ana")]),
        "C:\\c.jpg": jpegOf([jfif()]),
        "C:\\d.jpg": "text",
    };
    const glint = await start(files);
    const page = await glint.run("Take out facts…", ...Object.keys(files));
    const [goes, stays] = [
        { chip: "Goes", tone: "warn" },
        { chip: "Stays", tone: "good" },
    ];
    const said = [
        ["Where it was taken", 1, "Coordinates: 53.54583, 9.96617"],
        ["When it was taken", 1, "Taken: May 3, 2026 7:14:09 AM"],
        ["Titles, keywords, people, author", 1, "Comment: by Ana"],
        ["Camera, lens, numbers, programs", 1, "Camera: NIKON D850"],
        ["Exposure and other settings", 1, "Exposure time: 1/250 s"],
    ];
    assert.deepEqual(
        page.rows,
        said.map((row, at) => [...row, at ? stays : goes]),
    );
    assert.deepEqual(page.buttons, ["Save 1 copy", "Change 1 file"]);
    assert.deepEqual(page.texts, ["1 file isn't a photo that can be read here"]);
    await page.fill("way", "all");
    assert.deepEqual(
        page.rows,
        said.map((row) => [...row, goes]),
    );
    assert.deepEqual(page.buttons, ["Save 2 copies", "Change 2 files"]);
});

test("a video behind the picture is said, as it can name the place, too", async () => {
    const photo = jpegOf([exifSegment(exifOf(cameraExif()))], undefined, box("ftyp", "mp42"));
    const page = await (await start({ [PHOTO]: photo })).run("Take out facts…", PHOTO);
    assert.ok(page.texts.includes("A video behind the picture can say the place too. It goes with everything"));
    assert.deepEqual(page.rows.at(-1), [
        "Behind the picture: a video, or its brightness for HDR",
        1,
        "",
        { chip: "Stays", tone: "good" },
    ]);
    assert.equal((await without("all", photo)).length, jpegOf([]).length);
});

test("a preview behind the picture loses the place, too", async () => {
    const small = jpegOf([exifSegment(exifOf(cameraExif()))], jpegPicture(60, 40));
    // Before the picture there is a list of all that are in the file.
    const photo = jpegOf([segment(0xe2, "MPF\0", "II*\0")], undefined, joined([small, small]));
    const left = await without("place", photo);
    assert.equal(left.length, photo.length);
    assert.ok(NUMBERS.every((part) => !has(left, part)));
});

test("what is chosen right before the button is pressed says which photos lose something", async () => {
    // Only the first of them says where it was taken.
    const files = {
        "C:\\a.jpg": jpegOf([exifSegment(exifOf(cameraExif()))]),
        "C:\\b.jpg": jpegOf([segment(0xfe, "by Ana")]),
    };
    const glint = await start(files);
    const page = await glint.run("Take out facts…", ...Object.keys(files));
    const choosing = page.fill("way", "all");
    // Glint does that when a button is pressed meanwhile.
    page.stop();
    await page.press("Change 1 file");
    await choosing;
    assert.deepEqual(page.texts, ["2 files are changed"]);
    assert.deepEqual(new Uint8Array(glint.bytes("C:\\b.jpg")), jpegOf([]));
});

test("copies stand beside the photos, and don't take the place of others", async () => {
    const photo = jpegOf([exifSegment(exifOf(cameraExif()))]);
    const glint = await start({ [PHOTO]: photo, "C:\\Photos\\a (no place).jpg": "mine" });
    const page = await glint.run("Take out facts…", PHOTO);
    await page.press("Save 1 copy");
    assert.deepEqual(glint.paths, [PHOTO, "C:\\Photos\\a (no place).jpg", "C:\\Photos\\a (no place) (2).jpg"]);
    assert.equal(glint.text("C:\\Photos\\a (no place).jpg"), "mine");
    await page.open(0);
    assert.deepEqual(glint.opened, ["C:\\Photos\\a (no place) (2).jpg"]);
});

test("a photo that is changed while the page is open stays as it is then", async () => {
    const data = jpegOf([exifSegment(exifOf(cameraExif()))]);
    const glint = await start({ [PHOTO]: { data, modified: new Date(2025, 0) } });
    const [page, later] = [await glint.run("Take out facts…", PHOTO), await glint.run("Take out facts…", PHOTO)];
    const clock = await glint.run("Set the clock right…", PHOTO);
    await clock.fill("Hours later", 1);
    await clock.press("Change 1 photo");
    const changed = glint.bytes(PHOTO);
    await page.press("Change 1 file");
    assert.deepEqual(page.texts, ["1 file could not be done"]);
    assert.deepEqual(page.rows, [["a.jpg", "It has changed meanwhile. Choose the command once more"]]);
    assert.deepEqual([glint.bytes(PHOTO), glint.paths], [changed, [PHOTO]]);
    // Another program can have done it, too.
    await (await glint.run("Take out facts…", PHOTO)).press("Change 1 file");
    await later.press("Change 1 file");
    assert.deepEqual(later.texts, ["There is nothing to take out"]);
});

test("a damaged photo is said, and the others are done", async () => {
    const photo = jpegOf([jfif(), exifSegment(exifOf(cameraExif()))]);
    const glint = await start({ "C:\\a.jpg": photo, "C:\\b.jpg": photo.with(5, 15) });
    const page = await glint.run("Take out facts…", "C:\\a.jpg", "C:\\b.jpg");
    await page.fill("way", "all");
    await page.press("Change 2 files");
    assert.deepEqual(page.texts, ["1 file is changed", "1 file could not be done"]);
});

test("when the person stops it, the photos that are done are said", async () => {
    const photo = jpegOf([exifSegment(exifOf(cameraExif()))]);
    const glint = await start(Object.fromEntries(Array.from({ length: 9 }, (_, at) => [`C:\\${at}.jpg`, photo])));
    const page = await glint.run("Take out facts…", ...glint.paths);
    // It takes eight at a time.
    page.stop(({ done }) => done === 8);
    await page.press("Save 9 copies");
    assert.deepEqual([page.texts, page.rows.length, glint.paths.length], [["8 copies are written"], 8, 17]);
});
