import assert from "node:assert/strict";
import { test } from "node:test";
import type { Item } from "glint";
import { startGlint } from "glint/test";
import plugin from "../main.ts";
import { groupsOf } from "../pages/groups.ts";
import { answersOf } from "../photo/answers.ts";
import { integerBytes, joined, toBytes, type Bytes } from "../photo/bytes.ts";
import { saysPlace, withoutAll, withoutPlace, withTaken } from "../photo/changes.ts";
import { photoIn } from "../photo/photo.ts";
import { summaryOf } from "../photo/summary.ts";
import manifest from "../plugin.json" with { type: "json" };
import { box, chunk, cr3Of, exifSegment, heicOf, iptcSegment, jfif, jpegOf, jpegPicture } from "./formats.ts";
import { pngOf, rafOf, segment, webpChunk, webpOf, xmpSegment } from "./formats.ts";
import { cameraExif, exifOf, HAMBURG, iptcOf, long, part, raw, short, TAG, text, withItems, xmpOf } from "./making.ts";
import type { Directory } from "./making.ts";
import { PILLOW_AVIF, PILLOW_JPEG, PILLOW_PNG, PILLOW_TIFF, PILLOW_WEBP, WINDOWS_HEIC } from "./others.ts";
import { factsOf } from "./showing.ts";
import { without } from "./taking.ts";

const jpegWith = (exif: Bytes): Bytes => jpegOf([jfif(), exifSegment(exif)]);

const DAMAGED = "It is damaged. Save it anew with another program first";

/** Does with a photo all that the commands do. It may say that the file is damaged, but all else is a fault. */
async function goOver(item: Item): Promise<void> {
    const photo = await photoIn(item);
    if (!photo) return;
    await groupsOf(photo, await answersOf(photo));
    await photo.behind?.();
    await saysPlace(photo);
    const { taken = 0 } = (await summaryOf(item, true)) ?? {};
    for (const changing of [withoutPlace(photo), withoutAll(photo), withTaken(photo, taken, taken + 1000)]) {
        const edits = await changing.catch((error: unknown) => {
            assert.equal(error instanceof Error && error.message, DAMAGED, item.name);
            return [];
        });
        for (const { at, length } of edits) assert.ok(at >= 0 && at + length <= item.size, `${item.name}: ${at}`);
    }
}

/** Broken photos of each kind, made of one that is right. */
const KINDS: Record<string, Bytes> = {
    jpeg: PILLOW_JPEG,
    png: PILLOW_PNG,
    webp: PILLOW_WEBP,
    avif: PILLOW_AVIF,
    tiff: PILLOW_TIFF,
    heic: WINDOWS_HEIC,
    raw: rafOf(
        jpegOf([exifSegment(exifOf(cameraExif())), iptcSegment(iptcOf([5, "Cranes"], [90, "Hamburg"]))]),
        60,
        40,
    ),
    boxes: cr3Of(
        { CMT1: exifOf(cameraExif()), CMT2: exifOf(cameraExif()), CMT4: exifOf(HAMBURG) },
        xmpOf("<dc:title/>"),
    ),
};

test("a photo that is cut off anywhere is read as far as it goes", async () => {
    for (const [kind, whole] of Object.entries(KINDS)) {
        const lengths = Array.from({ length: Math.ceil(whole.length / 7) }, (_, at) => at * 7);
        const files = Object.fromEntries(lengths.map((length) => [`C:\\${length}.${kind}`, whole.slice(0, length)]));
        await withItems(files, (items) => Promise.all(items.map(goOver)));
    }
});

test("a photo with wrong bytes anywhere is read as well as can be", async () => {
    for (const [kind, whole] of Object.entries(KINDS)) {
        const files: Record<string, Bytes> = {};
        for (let at = 0; at < whole.length; at += 11) {
            files[`C:\\${at} all.${kind}`] = whole.with(at, 0xff);
            files[`C:\\${at} one.${kind}`] = whole.with(at, whole[at] ^ 1);
        }
        await withItems(files, (items) => Promise.all(items.map(goOver)));
    }
});

test("directories that lead back to each other are read once", async () => {
    // The place of the next directory is the last thing in the first one, which begins at 8 and has one entry here.
    const ring = exifOf({ [TAG.author]: text("Ana") }, { isLittle: true });
    ring.set(integerBytes(8, 4, true), 8 + 2 + 12);
    assert.equal((await factsOf(jpegWith(ring))).Author, "Ana");
    // The same in a TIFF, whose pages are such directories, and with one that is said to be below itself.
    const files = { "C:\\a.tif": ring, "C:\\b.tif": exifOf({ [TAG.author]: text("Ana"), 0x014a: long(8, 8, 8) }) };
    await withItems(files, (items) => Promise.all(items.map(goOver)));
});

test("what stands behind the end, or has no type that there is, is passed over", async () => {
    const wrong = (type: number, count: number, at: number): Directory[number] => ({
        type,
        count,
        bytes: () => integerBytes(at, 4),
    });
    const facts = await factsOf(
        jpegWith(
            exifOf({
                [TAG.description]: wrong(2, 100, 0xfffffff0),
                [TAG.make]: wrong(2, 0xffffffff, 8),
                [TAG.model]: text("X-T5"),
                [TAG.software]: wrong(99, 4, 8),
                [TAG.author]: wrong(2, 0, 0),
                [TAG.shot]: {
                    [TAG.iso]: text("much"),
                    [TAG.exposure]: part([1, 60]),
                    [TAG.lens]: wrong(5, 0x20000000, 8),
                },
                [TAG.place]: long(0x7fffffff),
            }),
        ),
    );
    const { Format, Pixels, Megapixels, ...others } = facts;
    assert.deepEqual(others, { Camera: "X-T5", "Exposure time": "1/60 s" });
});

test("a count of entries that is too large doesn't hide those that are there", async () => {
    const exif = exifOf({ [TAG.author]: text("Ana"), [TAG.model]: text("X-T5") });
    exif.set([0xff, 0xff], 8);
    const { Author, Camera } = await factsOf(jpegWith(exif));
    assert.deepEqual([Author, Camera], ["Ana", "X-T5"]);
});

test("EXIF that is none is passed over, and what is behind it is still read", async () => {
    const broken = [new Uint8Array(), toBytes("XX\0*\0\0\0\x08"), toBytes("II*"), new Uint8Array(20).fill(0xff)];
    const segments = [...broken.map(exifSegment), exifSegment(exifOf({ [TAG.author]: text("Ana") }))];
    assert.equal((await factsOf(jpegOf(segments))).Author, "Ana");
});

test("a property in XMP with a broken name doesn't hide the others", async () => {
    // One begins with a zero, and the name of the other is only a space of an old Windows.
    const xmp = xmpOf(
        "<dc:title>Cranes</dc:title><\0xmp:Label>1</\0xmp:Label><\xa0>2</\xa0><dc:rights>Ana</dc:rights>",
    );
    const { Title, Copyright } = await factsOf(jpegOf([xmpSegment(xmp)]));
    assert.deepEqual([Title, Copyright], ["Cranes", "Ana"]);
});

test("numbers that nobody can have meant don't stop the reading of a HEIC", async () => {
    const heic = heicOf({ exif: exifOf(cameraExif()), xmp: xmpOf("<dc:title>Cranes</dc:title>") });
    const wrong = (name: string, more: number, bytes: number[]) => {
        const copy = heic.slice();
        const at = Array.from(copy).findIndex((_, at) => toBytes(name).every((byte, next) => copy[at + next] === byte));
        copy.set(bytes, at + more);
        return copy;
    };
    const files = {
        // How many items there are, how long the box is that says where they are, and how many properties a picture has.
        "C:\\items.heic": wrong("iloc", 10, [0xff, 0xff]),
        "C:\\length.heic": wrong("iloc", -4, [0x7f, 0xff, 0xff, 0xff]),
        "C:\\owners.heic": wrong("ipma", 8, [0xff, 0xff, 0xff, 0xff]),
        "C:\\none.heic": wrong("ipma", -4, [0, 0, 0, 0]),
        "C:\\large.heic": joined([
            box("ftyp", "heic"),
            integerBytes(1, 4),
            toBytes("meta"),
            new Uint8Array(8).fill(0xff),
        ]),
    };
    await withItems(files, (items) => Promise.all(items.map(goOver)));
});

test("a photo that has another end than its kind is still read", async () => {
    const png = pngOf([]);
    const glint = await startGlint({
        plugin,
        manifest,
        files: { "C:\\a.jpg": png, "C:\\b.heic": jpegOf([], jpegPicture(60, 40)) },
    });
    assert.equal((await glint.run("Photo facts…", "C:\\a.jpg")).facts.Format, "PNG");
    assert.equal((await glint.run("Photo facts…", "C:\\b.heic")).facts.Format, "JPEG");
});

test("a file whose parts aren't where they should be stays as it is", async () => {
    const exif = exifOf(cameraExif());
    const jpeg = jpegOf([jfif(), exifSegment(exif)]);
    const png = pngOf([chunk("gAMA", integerBytes(45455, 4)), chunk("tEXt", "Author\0Ana")]);
    const webp = webpOf([webpChunk("EXIF", exif)], 0x08);
    const heic = heicOf({ behind: box("more", "Ana") });
    const page = exifOf({ 0x0111: long(170), 0x0117: long(16), [TAG.author]: text("Ana") }, { start: 128 });
    const tiff = joined([page, new Uint8Array(16)]).fill(0xff, 8, 128);
    tiff.set(integerBytes(8, 4), 4);
    const photos: Record<string, Bytes> = {
        // The length of a segment, a chunk or a box is too small or too large. What comes behind it can't be found then.
        "short.jpg": jpeg.with(5, 15),
        "long.jpg": jpeg.with(4, 0xff),
        "short.png": png.with(36, 3),
        "long.png": png.with(33, 0xff),
        "short.webp": webp.with(4, 20).with(5, 0),
        "long.webp": webp.with(35, 0xff),
        "long.heic": heic.with(heic.length - 11, 0xff),
        // What is said of the picture is said to stand where the picture is, too.
        "covered.heic": heicOf({ exif, isPictureLast: true, noteLength: 2000 }),
        // The first directory is said to be in the white pixels of one page, and that of another page is behind them.
        "white.tif": tiff,
    };
    for (const [name, bytes] of Object.entries(photos)) {
        const path = `C:\\${name}`;
        const glint = await startGlint({ plugin, manifest, files: { [path]: bytes } });
        const page = await glint.run("Take out facts…", path);
        await page.fill("way", "all");
        await page.press("Change 1 file");
        assert.deepEqual([page.texts, page.rows], [["1 file could not be done"], [[name, DAMAGED]]], name);
        assert.deepEqual(new Uint8Array(glint.bytes(path)), bytes, name);
    }
});

test("a JPEG whose first segment is cut short loses all facts, and that segment stays as it is", async () => {
    const start = segment(0xe0, "JFIF\0\x01\x01\0");
    const turned = exifSegment(exifOf({ [TAG.orientation]: short(6) }));
    const photo = jpegOf([start, segment(0xfe, "by Ana"), turned]);
    assert.deepEqual(await without("all", photo), jpegOf([start, turned]));
});

test("in a TIFF whose entries lie over its picture, nothing is changed", async () => {
    // Its pixels stand where the text is, too.
    const pixels = 8 + 2 + 5 * 12 + 4;
    const tiff = exifOf({
        0x0100: long(4),
        0x0101: long(4),
        [TAG.description]: raw(toBytes("0123456789abcdef"), 2),
        0x0111: long(pixels),
        0x0117: long(16),
    });
    assert.equal(tiff.indexOf(0x30, pixels), pixels);
    await withItems({ "C:\\a.tif": tiff }, async ([item]) => {
        const photo = await photoIn(item);
        assert.ok(photo);
        await assert.rejects(withoutAll(photo), { message: DAMAGED });
    });
});
