import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint, type FileData } from "glint/test";
import plugin from "../main.ts";
import { joined, toBytes, type Bytes } from "../photo/bytes.ts";
import manifest from "../plugin.json" with { type: "json" };
import { box, chunk, exifSegment, heicOf, iptcSegment, jfif, jpegOf, pngOf, profileSegment } from "./formats.ts";
import { segment, webpChunk, webpOf } from "./formats.ts";
import { cameraExif, exifOf, HAMBURG, iptcOf, long, packed, part, profileOf, raw, short } from "./making.ts";
import { signedPart, TAG, text, xmpOf, type Directory } from "./making.ts";
import { LOSSLESS_WEBP, LOSSY_WEBP } from "./others.ts";
import { factsOf, pageOf, PHOTO } from "./showing.ts";

const start = (files: Record<string, FileData>) => startGlint({ plugin, manifest, files });

const jpegWith = (exif: Directory): Bytes => jpegOf([exifSegment(exifOf(exif))]);

/** The facts of a JPEG with this EXIF. */
const factsWith = (exif: Directory) => factsOf(jpegWith(exif));

test("a photo shows when, where and how it was taken, in groups", async () => {
    const shot = {
        [TAG.program]: short(3),
        [TAG.zone]: text("+02:00"),
        [TAG.focalLength]: part([35, 1]),
        [TAG.focalLengthFull]: short(52),
        [TAG.serial]: text("6012345"),
        [TAG.flash]: short(16),
    };
    const page = await pageOf(jpegOf([exifSegment(exifOf(cameraExif(shot, { [TAG.software]: text("Ver.1.10 ") })))]));
    assert.equal(page.title, "a.jpg");
    assert.deepEqual(page.texts, [
        "#### When",
        "#### Where",
        "[Show it on OpenStreetMap](https://www.openstreetmap.org/?mlat=53.545833&mlon=9.966167#map=16/53.545833/9.966167)",
        "#### Camera",
        "#### Settings",
        "#### Picture",
    ]);
    assert.deepEqual(page.facts, {
        Taken: "May 3, 2026, 7:14:09 AM (UTC+02:00)",
        Coordinates: "53.54583, 9.96617",
        Camera: "NIKON D850",
        "Serial number": "6012345",
        Lens: "NIKKOR Z 24-70mm f/2.8 S",
        Software: "Ver.1.10",
        "Exposure time": "1/250 s",
        Aperture: "f/2.8",
        ISO: "400",
        "Focal length": "35 mm (as 52 mm in full frame)",
        Program: "Aperture priority",
        Flash: "Did not fire",
        Format: "JPEG",
        Pixels: "6000 × 4000",
        Megapixels: { number: 24 },
    });
});

test("the coordinates and all facts can be copied", async () => {
    const glint = await start({ [PHOTO]: jpegWith({ [TAG.author]: text("Ana"), [TAG.place]: HAMBURG }) });
    const page = await glint.run("Photo facts…", PHOTO);
    await page.press("Copy the coordinates");
    await page.press("Copy all as text");
    assert.deepEqual(glint.copied, [
        "53.545833, 9.966167",
        `Where
Coordinates: 53.54583, 9.96617

Picture
Format: JPEG
Pixels: 6000 × 4000
Megapixels: 24

Words and people
Author: Ana`,
    ]);
});

test("the time at which a PNG was changed is a moment, and it is none when its numbers aren't one", async () => {
    const changedOf = async (...bytes: number[]) =>
        (await factsOf(pngOf([], [chunk("tIME", Uint8Array.from(bytes))]), "C:\\a.png")).Changed;
    assert.deepEqual(await changedOf(0x07, 0xea, 5, 3, 7, 14, 9), { date: Date.UTC(2026, 4, 3, 7, 14, 9) });
    assert.deepEqual([await changedOf(0, 0, 0, 0, 0, 0, 0), await changedOf(0x07, 0xea, 5)], [undefined, undefined]);
});

test("the time at which a PNG was created is shown as a program wrote it when it can't be read", async () => {
    const whenOf = async (created: string, ...more: Bytes[]) => {
        const { Taken, Created } = await factsOf(
            pngOf([chunk("tEXt", "Creation Time\0", created), ...more]),
            "C:\\a.png",
        );
        return [Taken, Created];
    };
    const taken = "May 3, 2026, 7:14:09 AM";
    assert.deepEqual(await whenOf("5/3/26"), [undefined, "5/3/26"]);
    assert.deepEqual(await whenOf("2026-05-03T07:14:09Z"), [taken, undefined]);
    const exif = chunk("eXIf", exifOf(cameraExif()));
    assert.deepEqual(await whenOf("2026:05:09 20:15:00", exif), [taken, "May 9, 2026, 8:15:00 PM"]);
});

test("other times are shown only when they aren't the one at which it was taken", async () => {
    const { Changed, "Made digital": digital } = await factsWith(
        cameraExif({}, { [TAG.changed]: text("2026:05:09 20:15:00") }),
    );
    assert.deepEqual([Changed, digital], ["May 9, 2026, 8:15:00 PM", undefined]);
    const place = { ...HAMBURG, 7: part([5, 1], [14, 1], [9, 1]), 29: text("2026:05:03") };
    const facts = await factsWith(cameraExif({}, { [TAG.place]: place }));
    assert.deepEqual(facts["Time by GPS"], { date: Date.UTC(2026, 4, 3, 5, 14, 9) });
});

test("a place says how high it is, where the camera looked, and how fast it was", async () => {
    const placeOf = async (more: Directory) => {
        const { Height, Direction, Speed } = await factsWith({ [TAG.place]: { ...HAMBURG, ...more } });
        return [Height, Direction, Speed];
    };
    const high = {
        5: raw(Uint8Array.of(0), 1),
        6: part([1234, 10]),
        12: text("K"),
        13: part([501, 10]),
        17: part([3595, 10]),
    };
    assert.deepEqual(await placeOf(high), ["123 m above the sea", "North (360°)", "50 km/h"]);
    const low = { 5: raw(Uint8Array.of(1), 1), 6: part([12, 1]), 12: text("N"), 13: part([1, 1]), 17: part([225, 1]) };
    assert.deepEqual(await placeOf(low), ["12 m below the sea", "Southwest (225°)", "1 knot"]);
    assert.deepEqual(await placeOf({ 6: part([0, 0]), 13: part([0, 1]), 17: part([0, 0]) }), [
        undefined,
        undefined,
        undefined,
    ]);
});

test("settings have the words of photographers, and what is usual isn't said", async () => {
    const settingsOf = async (shot: Directory) => {
        const { Format, Pixels, Megapixels, ...facts } = await factsWith({ [TAG.shot]: shot });
        return facts;
    };
    const usual = {
        [TAG.correction]: signedPart(0, 6),
        0x9208: short(0),
        0xa402: short(0),
        0xa404: part([1, 1]),
        0xa406: short(0),
        0xa408: short(0),
    };
    assert.deepEqual(await settingsOf(usual), {});
    const chosen = {
        [TAG.correction]: signedPart(-2, 3),
        [TAG.flash]: short(0x19),
        0x9206: part([25, 10]),
        0x9207: short(5),
        0xa402: short(1),
        0xa404: part([2, 1]),
    };
    assert.deepEqual(await settingsOf(chosen), {
        "Exposure correction": "-0.7 EV",
        Exposure: "Set by hand",
        Metering: "Matrix",
        Flash: "Fired",
        Distance: "2.5 m",
        "Digital zoom": "2×",
    });
    assert.equal((await settingsOf({ [TAG.correction]: signedPart(1, 3) }))["Exposure correction"], "+0.3 EV");
    // A camera without a flash says so, and one that looked as far as it can writes the greatest number.
    assert.deepEqual(
        await settingsOf({ [TAG.flash]: short(0x20), 0x9206: part([0xffffffff, 1]), 0x9207: short(255) }),
        { Distance: "Endless" },
    );
});

test("a focal length is said twice only when a full frame would need another one", async () => {
    const lengthOf = async (length: [number, number], ...full: number[]) => {
        const [more] = full.map((number) => ({ [TAG.focalLengthFull]: short(number) }));
        return (await factsWith({ [TAG.shot]: { [TAG.focalLength]: part(length), ...more } }))["Focal length"];
    };
    assert.equal(await lengthOf([44, 10], 26), "4.4 mm (as 26 mm in full frame)");
    assert.deepEqual([await lengthOf([50, 1], 50), await lengthOf([50, 1])], ["50 mm", "50 mm"]);
});

test("the density has the unit that the file names", async () => {
    const densityOf = async (unit: number) =>
        (await factsWith({ 0x011a: part([300, 1]), 0x0128: short(unit) })).Density;
    assert.deepEqual([await densityOf(2), await densityOf(3)], ["300 dots per inch", "300 dots per cm"]);
});

test("each kind of WebP says its size", async () => {
    const pixelsOf = async (bytes: Bytes) => (await factsOf(bytes, "C:\\a.webp")).Pixels;
    assert.deepEqual([await pixelsOf(LOSSLESS_WEBP), await pixelsOf(LOSSY_WEBP)], ["300 × 200", "300 × 200"]);
    assert.equal(await pixelsOf(webpOf([], 0)), "800 × 600");
});

test("a HEIC with longer numbers, as one with very many pictures has them, says the same", async () => {
    const photo = { exif: exifOf(cameraExif()), xmp: xmpOf("<dc:title>Cranes</dc:title>") };
    const heic = { ...photo, properties: [box("irot", Uint8Array.of(1))] };
    const facts = await factsOf(heicOf(heic), "C:\\a.heic");
    assert.deepEqual([facts.Camera, facts.Title, facts.Pixels], ["NIKON D850", "Cranes", "3024 × 4032"]);
    assert.deepEqual(await factsOf(heicOf({ ...heic, isLong: true }), "C:\\a.heic"), facts);
});

test("what stands far back in a file is read, too", async () => {
    // Behind these two segments, EXIF begins just before the first 64 KB end.
    const before = [segment(0xfe, "x".repeat(40_000)), segment(0xfe, "x".repeat(25_480))];
    const { Camera, Coordinates } = await factsOf(jpegOf([...before, exifSegment(exifOf(cameraExif()))]));
    assert.deepEqual([Camera, Coordinates], ["NIKON D850", "53.54583, 9.96617"]);
});

test("it says how the picture lies in the file, and has the size of the upright one", async () => {
    const all = await Promise.all(
        [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((number) => factsWith({ [TAG.orientation]: short(number) })),
    );
    const isWide = all.map(({ Pixels }) => Pixels === "6000 × 4000");
    assert.deepEqual(isWide, [true, true, true, true, true, false, false, false, false, true]);
    const stored = all.map(({ Stored }) => Stored);
    const [, , mirrored, upsideDown, both, sideMirrored, side, otherMirrored, other] = stored;
    assert.deepEqual([mirrored, upsideDown, both], ["Mirrored", "Upside down", "Upside down and mirrored"]);
    assert.deepEqual([sideMirrored, otherMirrored], ["On its side and mirrored", "On its side and mirrored"]);
    assert.deepEqual([side, other], ["On its side", "On its side"]);
    assert.deepEqual([stored[0], stored[1], stored[9]], [undefined, undefined, undefined]);
});

test("the colors have the name of their profile", async () => {
    const colorsOf = async (...segments: Bytes[]) => (await factsOf(jpegOf(segments))).Colors;
    assert.equal(await colorsOf(profileSegment(profileOf("Adobe RGB (1998)"))), "Adobe RGB (1998)");
    // One that is in two pieces, which can come in any order.
    const profile = profileOf("Display P3", true);
    const [first, second] = [profileSegment(profile.slice(0, 150), 1, 2), profileSegment(profile.slice(150), 2, 2)];
    assert.equal(await colorsOf(second, first), "Display P3");
    // Cameras say it in a directory of its own, without a profile.
    const adobe = { [TAG.shot]: { [TAG.colorSpace]: short(65535), [TAG.interoperability]: { 1: text("R03") } } };
    assert.equal(await colorsOf(exifSegment(exifOf(adobe))), "Adobe RGB");
    const others = {
        "C:\\a.heic": heicOf({ properties: [box("colr", "prof", profile)] }),
        "C:\\a.png": pngOf([chunk("iCCP", "mine\0\0", await packed(profile))]),
        "C:\\a.webp": webpOf([webpChunk("ICCP", profile)], 0x20),
    };
    for (const [path, bytes] of Object.entries(others)) {
        assert.equal((await factsOf(bytes, path)).Colors, "Display P3", path);
    }
});

test("what else is in the file has its size", async () => {
    const next = { 0x0201: long(400), 0x0202: long(8200) };
    const exif = exifOf({ [TAG.shot]: { [TAG.notes]: raw(new Uint8Array(3000)) } }, { next });
    const { "Small picture": small, "Notes of the camera": notes } = await factsOf(jpegOf([exifSegment(exif)]));
    assert.deepEqual([small, notes], [{ size: 8200 }, { size: 3000 }]);
});

test("what can't be read here has its size, too", async () => {
    const unreadOf = async (bytes: Bytes, path = PHOTO) => {
        const page = await pageOf(bytes, path);
        assert.ok(!page.texts.includes("It says nothing but how its picture is stored"));
        return page.facts["Parts that can't be read here"];
    };
    // A small copy of the picture before all else, and what Photoshop writes beside IPTC.
    assert.deepEqual(await unreadOf(jpegOf([jfif(4)])), { size: 12 });
    assert.deepEqual(await unreadOf(jpegOf([iptcSegment(iptcOf([5, "Cranes"]))])), { size: 31 });
    assert.deepEqual(await unreadOf(exifOf({ 0x0100: short(60), 0x8649: raw(iptcOf()) }), "C:\\a.tif"), { size: 31 });
    // Three kinds of segments that are mostly for something else.
    const others = [segment(0xe0, "JFXX\0small"), segment(0xe1, "heat"), segment(0xe2, "gains")];
    assert.deepEqual(await unreadOf(jpegOf(others)), { size: 19 });
    // EXIF that isn't any.
    const broken = toBytes("broken");
    assert.deepEqual(await unreadOf(jpegOf([exifSegment(broken)])), { size: 12 });
    assert.deepEqual(await unreadOf(pngOf([chunk("eXIf", broken)]), "C:\\a.png"), { size: 6 });
    assert.deepEqual(await unreadOf(webpOf([webpChunk("EXIF", broken)], 0), "C:\\a.webp"), { size: 6 });
    assert.deepEqual(await unreadOf(heicOf({ exif: broken }), "C:\\a.heic"), { size: 16 });
});

test("a video that a phone hides behind the picture is said", async () => {
    const video = joined([box("ftyp", "mp42", new Uint8Array(4), "isom"), new Uint8Array(3000)]);
    const noteOf = async (behind: Bytes) => (await pageOf(jpegOf([jfif()], undefined, behind))).texts.at(-1);
    assert.equal(await noteOf(video), "Behind the picture there is a video (2.9 KB)");
    assert.equal(await noteOf(toBytes("something else")), "Behind the picture there is something else (14 B)");
    // Some cameras fill up a file with zeros.
    assert.equal(await noteOf(new Uint8Array(3000)), "#### Picture");
});

test("a photo that says nothing says so", async () => {
    const page = await pageOf(jpegOf([jfif()]));
    assert.ok(page.texts.includes("It says nothing but how its picture is stored"));
    assert.deepEqual(page.buttons, ["Copy all as text"]);
});

test("several photos are a table, and a double click opens one", async () => {
    const later = cameraExif({ [TAG.taken]: text("2026:05:04 18:00:00") });
    const glint = await start({
        "C:\\a.jpg": jpegWith(cameraExif()),
        "C:\\b.jpg": jpegWith(later),
        "C:\\c.jpg": jpegOf([jfif()]),
        "C:\\d.jpg": "not a photo",
    });
    const page = await glint.run("Photo facts…", "C:\\a.jpg", "C:\\b.jpg", "C:\\c.jpg", "C:\\d.jpg");
    const [camera, lens, exposure] = ["NIKON D850", "NIKKOR Z 24-70mm f/2.8 S", "1/250 s, f/2.8, ISO 400"];
    assert.deepEqual(page.rows, [
        [
            "a.jpg",
            { date: new Date(2026, 4, 3, 7, 14, 9).getTime() },
            camera,
            lens,
            exposure,
            "6000 × 4000",
            "53.5458, 9.9662",
        ],
        [
            "b.jpg",
            { date: new Date(2026, 4, 4, 18).getTime() },
            camera,
            lens,
            exposure,
            "6000 × 4000",
            "53.5458, 9.9662",
        ],
        ["c.jpg", null, "", "", "", "6000 × 4000", null],
    ]);
    assert.ok(page.texts.includes("1 file isn't a photo that can be read here"));
    await page.open(1);
    assert.equal(page.title, "b.jpg");
    assert.equal(page.facts.Taken, "May 4, 2026, 6:00:00 PM");
    await page.press("Back to all photos");
    assert.equal(page.title, "Photo facts");
});

test("a file that is no photo is said by its name", async () => {
    const glint = await start({ "C:\\a.jpg": "", "C:\\b.jpg": "text" });
    await assert.rejects(glint.run("Photo facts…", "C:\\a.jpg"), {
        message: "“a.jpg” isn't a photo that can be read here",
    });
    await assert.rejects(glint.run("Photo facts…", "C:\\a.jpg", "C:\\b.jpg"), {
        message: "None of these files is a photo that can be read here",
    });
});
