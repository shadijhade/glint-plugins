import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import { columns } from "../columns.ts";
import plugin from "../main.ts";
import { integerBytes, joined, toBytes, type Bytes } from "../photo/bytes.ts";
import manifest from "../plugin.json" with { type: "json" };
import { box, cr3Of, exifSegment, heicOf, jfif, jpegOf, jpegPicture, rafOf, segment, xmpSegment } from "./formats.ts";
import { cameraExif, exifOf, HAMBURG, long, part, placeAt, raw, short, TAG, text, withItems } from "./making.ts";
import { xmpOf } from "./making.ts";
import type { Directory, Value } from "./making.ts";
import { PILLOW_AVIF, PILLOW_JPEG, PILLOW_PNG, PILLOW_WEBP, WINDOWS_HEIC } from "./others.ts";

/** The notes of a maker with one text: a directory behind `head`, with places that count from where EXIF begins. */
const notesWith = (head: string, tag: number, value: string): Value => ({
    type: 7,
    count: head.length + 18 + value.length,
    bytes(isLittle, at) {
        const number = (value: number, length: number) => integerBytes(value, length, isLittle);
        const row = [number(tag, 2), number(2, 2), number(value.length, 4), number(at + head.length + 18, 4)];
        return joined([toBytes(head), number(1, 2), ...row, number(0, 4), toBytes(value)]);
    },
});

/** What the columns say of a photo with these bytes. */
async function columnsOf(bytes: Bytes, name = "photo.jpg") {
    const glint = await startGlint({ plugin, manifest, files: { [`C:\\${name}`]: bytes } });
    return glint.columns(`C:\\${name}`);
}

const jpegWith = (exif: Directory): Bytes => jpegOf([jfif(), exifSegment(exifOf(exif))]);

const TAKEN = { date: new Date(2026, 4, 3, 7, 14, 9).getTime() };

const NIKON = {
    Taken: TAKEN,
    Camera: "NIKON D850",
    Lens: "NIKKOR Z 24-70mm f/2.8 S",
    Exposure: "1/250 s, f/2.8, ISO 400",
    Pixels: "6000 × 4000",
    Place: "53.5458, 9.9662",
};

test("the columns say when, with what, how and where a photo was taken", async () => {
    for (const isLittle of [false, true]) {
        const exif = exifOf(cameraExif(), { isLittle });
        assert.deepEqual(await columnsOf(jpegOf([jfif(), exifSegment(exif)])), NIKON);
    }
});

test("they say the same of what other programs have written in all formats", async () => {
    const canon = {
        Taken: TAKEN,
        Camera: "Canon EOS R5",
        Lens: "RF24-105mm F4 L IS USM",
        Exposure: "1/250 s, f/2.8, ISO 400",
        Pixels: "8 × 16",
        Place: "-33.8568, 151.2150",
    };
    const photos = { "a.jpg": PILLOW_JPEG, "a.png": PILLOW_PNG, "a.webp": PILLOW_WEBP, "a.avif": PILLOW_AVIF };
    for (const [name, bytes] of Object.entries(photos)) assert.deepEqual(await columnsOf(bytes, name), canon, name);
    const { Taken, Camera, Pixels } = await columnsOf(WINDOWS_HEIC, "a.heic");
    // Its time was given for Greenwich, and Windows wrote what the clock of that PC showed then.
    assert.deepEqual(
        [Taken, Camera, Pixels],
        [{ date: new Date(2026, 4, 3, 10, 14, 9).getTime() }, "Apple iPhone 17 Pro", "64 × 64"],
    );
});

test("a photo of a phone that lies on its side in the file has the size that is seen", async () => {
    const exif = exifOf({ [TAG.orientation]: short(6) });
    const size = async (bytes: Bytes) => (await columnsOf(bytes)).Pixels;
    assert.equal(await size(jpegOf([exifSegment(exif)])), "4000 × 6000");
    // A HEIC has a box for that, and nobody turns it once more for what EXIF says.
    assert.equal(await size(heicOf({ exif, properties: [box("irot", Uint8Array.of(3))] })), "3024 × 4032");
    assert.equal(await size(heicOf({ exif, properties: [box("irot", Uint8Array.of(2))] })), "4032 × 3024");
    assert.equal(await size(heicOf({ exif })), "4032 × 3024");
});

test("raw files of all makers are read", async () => {
    const { [TAG.shot]: shot, [TAG.place]: place, ...main } = cameraExif();
    assert.ok(!("type" in shot) && !("type" in place));
    const { [TAG.lens]: lens, ...shotOnly } = shot;
    const size = { 0x0100: long(8256), 0x0101: long(5504) };
    // A small picture comes first, and the raw one is below it.
    const small = { 0x0100: long(160), 0x0101: long(120) };
    const raw = { ...size, 0x0106: short(32803) };
    const photos = {
        "a.nef": exifOf(cameraExif({}, { ...small, 0x014a: raw }), { isLittle: true }),
        "a.dng": exifOf(cameraExif({}, { ...size, 0xc612: short(1), 0xc620: long(8256, 5504) })),
        "a.orf": exifOf(cameraExif({}, size), { isLittle: true, sign: 0x4f52 }),
        "a.cr3": cr3Of(
            {
                CMT1: exifOf(main),
                CMT2: exifOf({ ...shotOnly, 0xa002: long(8256), 0xa003: long(5504) }),
                CMT4: exifOf(place),
            },
            xmpOf("", `aux:Lens="${NIKON.Lens}"`),
        ),
        "a.raf": rafOf(jpegOf([exifSegment(exifOf(cameraExif()))], jpegPicture(1920, 1280)), 8256, 5504),
        // Panasonic says where the picture is on the sensor, and counts the sensitivity in an entry of its own.
        "a.rw2": exifOf(cameraExif({}, { 4: short(8), 5: short(16), 6: short(5512), 7: short(8272) }), {
            isLittle: true,
            sign: 0x55,
        }),
    };
    for (const [name, bytes] of Object.entries(photos)) {
        assert.deepEqual(await columnsOf(bytes, name), { ...NIKON, Pixels: "8256 × 5504" }, name);
    }
});

test("a photo is read once for all columns, and only its first bytes", async () => {
    const pixels = new Uint8Array(3 << 20).fill(0x55);
    const photo = jpegOf([jfif(), exifSegment(exifOf(cameraExif()))], jpegPicture(6000, 4000, pixels));
    const reads = await withItems({ "C:\\large.jpg": photo }, async ([item]) => {
        const lengths: number[] = [];
        const read = item.bytes.bind(item);
        item.bytes = async (at, length) => {
            const bytes = await read(at, length);
            lengths.push(bytes.length);
            return bytes;
        };
        const said = await Promise.all(Object.values(columns).map((column) => column(item)));
        assert.deepEqual(said.slice(1), Object.values(NIKON).slice(1));
        return lengths;
    });
    assert.deepEqual(reads, [64 << 10]);
});

test("a photo that is only online isn't downloaded for a column", async () => {
    const files = { "C:\\a.jpg": { data: jpegWith(cameraExif()), isOnline: true } };
    const glint = await startGlint({ plugin, manifest, files });
    assert.deepEqual(Object.values(await glint.columns("C:\\a.jpg")).filter(Boolean), []);
});

test("the columns are empty for what is no photo, or says nothing", async () => {
    const texts = { "empty.jpg": "", "note.jpg": "This is a text", "head.jpg": "\xff\xd8\xff", "a.png": "\x89PNG" };
    const files = Object.fromEntries(Object.entries(texts).map(([name, text]) => [`C:\\${name}`, text]));
    const glint = await startGlint({ plugin, manifest, files });
    for (const path of Object.keys(files)) {
        assert.deepEqual(Object.values(await glint.columns(path)).filter(Boolean), [], path);
    }
    const { Pixels, ...others } = await columnsOf(jpegOf([jfif()]));
    assert.equal(Pixels, "6000 × 4000");
    assert.deepEqual(Object.values(others).filter(Boolean), []);
});

test("a time that is none isn't shown", async () => {
    const takenOf = async (...times: string[]) => {
        const [taken = "", digitized = ""] = times;
        const shot = { [TAG.taken]: text(taken), [TAG.digitized]: text(digitized) };
        return (await columnsOf(jpegWith({ [TAG.shot]: shot }))).Taken;
    };
    // A camera whose clock isn't set, one with blanks, and days that no month has.
    for (const time of [
        "0000:00:00 00:00:00",
        "    :  :     :  :  ",
        "2026:13:01 10:00:00",
        "2026:02:30 10:00:00",
        "?",
    ]) {
        assert.equal(await takenOf(time), null, time);
        assert.deepEqual(await takenOf(time, "2026:05:03 07:14:09"), TAKEN, `${time}, but the other one is right`);
    }
    // Not all write it as they should.
    for (const time of [
        "2026-05-03 07:14:09",
        "2026/05/03 07:14:09",
        "2026:05:03 07.14.09",
        "2026:05:03T07:14:09+02:00",
    ]) {
        assert.deepEqual(await takenOf(time), TAKEN, time);
    }
});

test("a place is found however it is written, and zeros are none", async () => {
    const placeIn = async (place: Directory) => (await columnsOf(jpegWith({ [TAG.place]: place }))).Place;
    // Only degrees, and only degrees and minutes, with 0 / 0 for what isn't known.
    const written = {
        1: text("S"),
        2: part([33856784, 1000000], [0, 0], [0, 0]),
        3: text("W"),
        4: part([70, 1], [39, 1], [0, 0]),
    };
    assert.equal(await placeIn(written), "-33.8568, -70.6500");
    assert.equal(await placeIn({ ...HAMBURG, 1: text("S"), 3: text("W") }), "-53.5458, -9.9662");
    // Some places are on the equator, and one is a pole.
    assert.equal(await placeIn(placeAt([[0, 0, 0], "N"], [[32, 30, 0], "E"])), "0.0000, 32.5000");
    assert.equal(await placeIn(placeAt([[90, 0, 0], "S"], [[0, 0, 0], "E"])), "-90.0000, 0.0000");
    const nowhere = part([0, 1], [0, 1], [0, 1]);
    assert.equal(await placeIn({ ...HAMBURG, 2: nowhere, 4: nowhere }), null);
    assert.equal(await placeIn({ ...HAMBURG, 2: part([0, 0], [0, 0], [0, 0]) }), null);
    assert.equal(await placeIn({ ...HAMBURG, 2: part([200, 1], [0, 1], [0, 1]) }), null);
    assert.equal(await placeIn({ 0: raw(Uint8Array.of(2, 3, 0, 0), 1) }), null);
});

test("what EXIF doesn't say is taken from XMP", async () => {
    const xmp = xmpOf(
        "<exif:ISOSpeedRatings><rdf:Seq><rdf:li>200</rdf:li></rdf:Seq></exif:ISOSpeedRatings>",
        `exif:DateTimeOriginal="2026-05-03T07:14:09.37+02:00" tiff:Make="FUJIFILM" tiff:Model="X-T5"
         exif:ExposureTime="13/10" exif:FNumber="56/10" exif:GPSLatitude="53,32.75N" exif:GPSLongitude="9,57.97W"`,
    );
    assert.deepEqual(await columnsOf(jpegOf([jfif(), xmpSegment(xmp)])), {
        Taken: TAKEN,
        Camera: "FUJIFILM X-T5",
        Lens: "",
        Exposure: "1.3 s, f/5.6, ISO 200",
        Pixels: "6000 × 4000",
        Place: "53.5458, -9.9662",
    });
});

test("a camera is called as people call it", async () => {
    const cameraOf = async (make: string, model: string) =>
        (await columnsOf(jpegWith({ [TAG.make]: text(make), [TAG.model]: text(model) }))).Camera;
    assert.equal(await cameraOf("NIKON CORPORATION", "NIKON Z 8"), "NIKON Z 8");
    assert.equal(await cameraOf("OLYMPUS IMAGING CORP.  ", "E-M1MarkII      "), "OLYMPUS E-M1MarkII");
    assert.equal(await cameraOf("Canon", "Canon PowerShot G7 X"), "Canon PowerShot G7 X");
    assert.equal(await cameraOf("Hewlett-Packard Company", "HP PhotoSmart"), "Hewlett-Packard HP PhotoSmart");
    assert.equal(await cameraOf("Apple", "iPhone 17 Pro"), "Apple iPhone 17 Pro");
    assert.equal(await cameraOf("", "X-T5"), "X-T5");
});

test("an exposure is written as photographers do", async () => {
    const exposureOf = async (shot: Directory) => (await columnsOf(jpegWith({ [TAG.shot]: shot }))).Exposure;
    assert.equal(await exposureOf({ [TAG.exposure]: part([10, 1250]), [TAG.aperture]: part([4, 1]) }), "1/125 s, f/4");
    assert.equal(await exposureOf({ [TAG.exposure]: part([30, 1]), [TAG.iso]: short(100) }), "30 s, ISO 100");
    assert.equal(await exposureOf({ [TAG.exposure]: part([1, 0]), [TAG.aperture]: part([0, 1]) }), "");
    // Some say the time and the opening only as powers. An ISO of 65535 stands for one that is in another entry.
    const powers = { 0x9201: part([8, 1]), 0x9202: part([4, 1]), [TAG.iso]: short(65535), 0x8831: long(102400) };
    assert.equal(await exposureOf(powers), "1/256 s, f/4, ISO 102400");
});

test("a lens without a name is found in the notes of the camera, or by its range", async () => {
    const lensOf = async (make: string, shot: Directory) =>
        (await columnsOf(jpegWith({ [TAG.make]: text(make), [TAG.shot]: shot }))).Lens;
    const range = part([18, 1], [55, 1], [35, 10], [56, 10]);
    assert.equal(await lensOf("Pentax", { [TAG.lensRange]: range }), "18-55 mm f/3.5-5.6");
    assert.equal(
        await lensOf("Pentax", { [TAG.lensRange]: part([50, 1], [50, 1], [18, 10], [18, 10]) }),
        "50 mm f/1.8",
    );
    assert.equal(await lensOf("Pentax", { [TAG.lensRange]: part([0, 0], [0, 0], [0, 0], [0, 0]) }), "");
    const canon = { [TAG.notes]: notesWith("", 0x0095, "EF-S18-55mm f/3.5-5.6 IS") };
    assert.equal(await lensOf("Canon", canon), "EF-S18-55mm f/3.5-5.6 IS");
    const panasonic = { [TAG.notes]: notesWith("Panasonic\0\0\0", 0x0051, "LUMIX G VARIO 14-42/F3.5-5.6") };
    assert.equal(await lensOf("Panasonic", panasonic), "LUMIX G VARIO 14-42/F3.5-5.6");
    // Nikon has all of its notes in a block of their own, and Olympus has places in them that count from their beginning.
    const nikon = joined([toBytes("Nikon\0\x02\x10\0\0"), exifOf({ 0x0084: range })]);
    assert.equal(await lensOf("NIKON", { [TAG.notes]: raw(nikon) }), "18-55 mm f/3.5-5.6");
    for (const head of ["OLYMPUS\0MM\0\x03", "OM SYSTEM\0\0\0MM\0\x04"]) {
        const olympus = exifOf({ 0x2010: { 0x0203: text("OLYMPUS M.12-40mm F2.8") } }, { start: head.length });
        olympus.set(toBytes(head));
        assert.equal(await lensOf("OLYMPUS", { [TAG.notes]: raw(olympus) }), "OLYMPUS M.12-40mm F2.8");
    }
});

test("a segment that a camera filled up with 255 is still found", async () => {
    const photo = jpegOf([
        jfif(),
        Uint8Array.of(0xff, 0xff, 0xff),
        exifSegment(exifOf(cameraExif())),
        segment(0xfe, "ok"),
    ]);
    assert.deepEqual(await columnsOf(photo), NIKON);
});
