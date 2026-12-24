// "Make smaller…": pictures with fewer pixels, nothing that nobody needs, and nothing that would get larger.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Picture } from "glint";
import type { Page } from "glint/test";
import { toBytes } from "../pdf/bytes.ts";
import { dictOf, isStream, nameIn, numberIn, type Value } from "../pdf/values.ts";
import { bareJpeg } from "../picture/jpeg.ts";
import { drawing, JPEG, jpegHeld, jpegOf, jpegWith } from "./drawing.ts";
import { assertSound, book, desk, reading, stream, textIn, textsOn } from "./making.ts";

const FILE = "C:\\Scan.pdf";
const SMALLER = "C:\\Scan (smaller).pdf";

/** A picture in a PDF with plain pixels, each of its values another one so that nothing packs it. */
function image(width: number, height: number, about = "/ColorSpace/DeviceRGB"): string {
    const values = Array.from({ length: width * height * 3 }, (_, at) =>
        String.fromCharCode(((at * at * 7919) >> 5) & 255),
    );
    return stream(
        values.join(""),
        `/Type/XObject/Subtype/Image/Width ${width}/Height ${height}/BitsPerComponent 8${about}`,
    );
}

/** The resources of a page with these pictures, and what else is in them. */
const drawn = (names: string, more = "") => `/Resources<</Font<</F 3 0 R>>/XObject<<${names}>>${more}>>`;

/** What Glint is asked to write, as the stand-in tells it. */
interface Asked {
    readonly width: number;
    readonly height: number;
    readonly quality: number;
}

/** Makes `file` smaller as the person `set`s it, with a Glint whose JPEGs have so many bytes. */
async function smaller(file: Uint8Array, set: (page: Page) => Promise<void> = async () => {}, size = 400) {
    const glint = await desk({ files: { [FILE]: file } });
    const asked: Asked[] = [];
    const page = await glint.run("Make smaller…", FILE);
    await set(page);
    await drawing(
        async function (this: Picture, _, { quality = 0 } = {}) {
            const { width, height } = await this.size();
            asked.push({ width, height, quality });
            return new Uint8Array(jpegOf(width, height, { more: size - 309 }));
        },
        () => page.press("Show how small"),
    );
    return { glint, page, asked };
}

/** The sizes that the page shows as bars, by their names. */
function barsOn(page: Page): Record<string, number> {
    const bars: [name: string, value: { size: number }][] = page.blocks.find((block) => block.bars).bars;
    return Object.fromEntries(bars.map(([name, { size }]) => [name, size]));
}

/** All pictures in a PDF, each as its width, its height and how it is packed. */
const imagesIn = (bytes: Uint8Array) =>
    reading(bytes, async (pdf) => {
        const numbers = Array.from({ length: 200 }, (_, number) => number);
        const values = await Promise.all(numbers.map((number): Promise<Value> => pdf.object(number)));
        const images = values.filter(isStream).filter(({ dict }) => dict.has("Width"));
        return Promise.all(
            images.map(async ({ dict }) => [
                await numberIn(dict, "Width"),
                await numberIn(dict, "Height"),
                await nameIn(dict, "Filter"),
            ]),
        );
    });

test("a picture keeps as many pixels as one can see where it is drawn largest", async () => {
    // It is drawn half an inch wide on the first page, and one inch on the second, in a part that is drawn twice as large.
    const file = book(2, {
        page: (number) => drawn(number === 1 ? "/P 20 0 R" : "/Part 21 0 R"),
        objects: {
            19: stream("a profile", "/N 3"),
            20: image(300, 200, "/ColorSpace[/ICCBased 19 0 R]"),
            21: stream(
                "q 36 0 0 24 0 0 cm /P Do Q",
                `/Type/XObject/Subtype/Form/BBox[0 0 99 99]/Matrix[2 0 0 2 0 0]${drawn("/P 20 0 R")}`,
            ),
            101: stream("BT (Page 1) Tj ET q 36 0 0 24 10 10 cm /P Do Q"),
            102: stream("BT (Page 2) Tj ET /Part Do"),
        },
    });
    const { glint, page, asked } = await smaller(file, async (page) => {
        await page.fill("Pictures", 96);
        await page.fill("Quality of the pictures", 60);
    });
    assert.deepEqual(asked[0], { width: 96, height: 64, quality: 60 });
    await page.press("Save");
    const saved = glint.bytes(SMALLER);
    await assertSound(saved);
    assert.deepEqual(await imagesIn(saved), [[96, 64, "DCTDecode"]]);
    assert.deepEqual(await textsOn(saved), ["Page 1", "Page 2"]);
    // What its colors are exactly holds for the smaller one, too.
    assert.match(textIn(saved), /\/ColorSpace \[\/ICCBased/);
});

test("a picture is measured as it is turned, and what stands before it doesn't matter", async () => {
    const content = [
        "q 9 0 0 9 0 0 cm Q",
        // A small picture that stands in the content itself, and has what looks like its end in it.
        "BI /W 4 /H 2 /BPC 8 /CS /G ID aEI EIbQ 5 0 0 5 0 0 cm EI",
        // Half as large, and then turned by 90 degrees: it is two inches high and one wide.
        "q .5 0 0 .5 0 0 cm 0 288 -144 0 200 0 cm /P Do Q",
    ];
    const file = book(1, {
        page: () => drawn("/P 20 0 R"),
        objects: { 20: image(600, 300), 101: stream(content.join("\n")) },
    });
    const { asked } = await smaller(file, (page) => page.fill("Pictures", 96));
    assert.deepEqual(asked[0], { width: 192, height: 96, quality: 75 });
});

test("Glint gets a grey picture as grey pixels, and a JPEG as it is", async () => {
    const about = "/Type/XObject/Subtype/Image/BitsPerComponent 8";
    const file = book(1, {
        page: () => drawn("/P 20 0 R/G 21 0 R"),
        objects: {
            20: stream(
                textIn(jpegOf(300, 200, { more: 3000 })),
                `${about}/Width 300/Height 200/ColorSpace/DeviceRGB/Filter/DCTDecode`,
            ),
            21: stream("\x05\xc8", `${about}/Width 2/Height 1/ColorSpace/DeviceGray`),
        },
    });
    const glint = await desk({ files: { [FILE]: file } });
    const page = await glint.run("Make smaller…", FILE);
    const given = new Set<string>();
    await drawing(
        async function (this: Picture) {
            const { width, height, data } = await this.pixels();
            given.add(width > 2 ? `${width} × ${height}` : String(data));
            return new Uint8Array(jpegOf(150, 100));
        },
        () => page.press("Show how small"),
    );
    await page.press("Save");
    assert.deepEqual([...given].sort(), ["300 × 200", "5,5,5,255,200,200,200,255"]);
    assert.deepEqual(await imagesIn(glint.bytes(SMALLER)), [
        [150, 100, "DCTDecode"],
        [2, 1, undefined],
    ]);
});

test("a picture keeps all pixels that a pattern or a note draws, as nobody measures it there", async () => {
    const users = {
        "a note": `/Annots[<</Subtype/Stamp/Rect[0 0 9 9]/AP<</N 22 0 R>>>>]${drawn("/P 20 0 R")}`,
        "a pattern": drawn("/P 20 0 R", "/Pattern<</T 22 0 R>>"),
    };
    for (const [user, page] of Object.entries(users)) {
        const file = book(1, {
            page: () => page,
            objects: {
                20: image(300, 200),
                22: stream("/P Do", `/Type/XObject/Subtype/Form/BBox[0 0 9 9]${drawn("/P 20 0 R")}`),
                101: stream("BT (Page 1) Tj ET q 7 0 0 5 0 0 cm /P Do Q"),
            },
        });
        assert.deepEqual((await smaller(file)).asked[0], { width: 300, height: 200, quality: 75 }, user);
    }
});

test("what would only get larger stays as it is, and a file that gets hardly smaller isn't written", async () => {
    const file = book(1, { page: () => drawn("/P 20 0 R"), objects: { 20: image(20, 10) } });
    const { glint, page } = await smaller(file, async () => {}, 600);
    await page.press("Save");
    assert.deepEqual(await imagesIn(glint.bytes(SMALLER)), [[20, 10, undefined]]);
    // What is as small as it can be already.
    const again = await smaller(glint.bytes(SMALLER), async () => {}, 600);
    assert.ok(again.page.texts.includes("A file that gets hardly any smaller this way isn't written"));
    await assert.rejects(again.page.press("Save"));
});

test("pictures where a value is no color stay as they are", async () => {
    const kinds = {
        "a list of colors": "/ColorSpace[/Indexed/DeviceRGB 1<000000FFFFFF>]",
        "a color that is left out": "/ColorSpace/DeviceRGB/Mask[0 9 0 9 0 9]",
        "values the other way round": "/ColorSpace/DeviceRGB/Decode[1 0 1 0 1 0]",
        inks: "/ColorSpace[/Separation/Gold/DeviceRGB 5 0 R]",
        "colors that are mixed with the ground": "/ColorSpace/DeviceRGB/SMask 21 0 R",
        "a single bit for each value": "/ColorSpace/DeviceRGB/BitsPerComponent 1",
    };
    const mask = image(60, 40, "/ColorSpace/DeviceGray/Matte[1 1 1]");
    for (const [kind, about] of Object.entries(kinds)) {
        const file = book(1, { page: () => drawn("/P 20 0 R"), objects: { 20: image(60, 40, about), 21: mask } });
        assert.deepEqual((await smaller(file)).asked, [], kind);
    }
});

test("how solid the pixels of a picture are isn't changed", async () => {
    const mask = image(50, 40).replace("/DeviceRGB", "/DeviceGray");
    const file = book(1, {
        page: () => drawn("/P 20 0 R"),
        objects: { 20: image(60, 40, "/ColorSpace/DeviceRGB/SMask 21 0 R"), 21: mask },
    });
    const { glint, page, asked } = await smaller(file);
    await page.press("Save");
    assert.ok(asked.length && asked.every(({ width }) => width === 60));
    assert.deepEqual(await imagesIn(glint.bytes(SMALLER)), [
        [60, 40, "DCTDecode"],
        [50, 40, "FlateDecode"],
    ]);
});

test("without a wish for the pictures they stay as they are, and all else is packed", async () => {
    const text = "0 0 m 10 10 l S ".repeat(500);
    const file = book(1, {
        page: () => `/Thumb 23 0 R/PieceInfo<</Secret(of a program)>>${drawn("/P 20 0 R")}`,
        objects: { 20: image(60, 40), 23: image(30, 20), 101: stream(`BT (Page 1) Tj ET ${text}`) },
    });
    const { glint, page, asked } = await smaller(file, (page) => page.fill("Pictures", -1));
    assert.deepEqual(asked, []);
    await page.press("Save");
    const saved = glint.bytes(SMALLER);
    assert.deepEqual(
        (await imagesIn(saved)).map(([width]) => width),
        [60],
    );
    assert.ok(!textIn(saved).includes("of a program") && saved.length < file.length - text.length / 2);
    assert.deepEqual(await textsOn(saved), ["Page 1"]);
});

test("pages without notes don't get one list for all of them, as a note on one would be on each then", async () => {
    const text = `BT (Page) Tj ET ${"0 0 m 10 10 l S ".repeat(500)}`;
    const file = book(2, {
        page: (number) => `/Annots ${number + 20} 0 R`,
        objects: { 21: "[]", 22: "[]", 101: stream(text), 102: stream(text) },
    });
    const { glint, page } = await smaller(file);
    await page.press("Save");
    const [first, second] = await reading(glint.bytes(SMALLER), ({ pages }) =>
        Promise.all(pages.map(async ({ ref }) => (await dictOf(ref))?.get("Annots"))),
    );
    assert.ok(first && second);
    assert.notDeepEqual(first, second);
});

test("what each page has for itself but is the same is there once", async () => {
    const pages = [1, 2, 3, 4];
    const file = book(4, {
        page: (number) => drawn(`/P ${number + 20} 0 R`),
        // Their colors are described in an object each, and these are the same too.
        objects: Object.fromEntries(
            pages.flatMap((number) => [
                [number + 100, stream(`BT (Page ${number}) Tj ET ${"q ".repeat(number)}`)],
                [number + 20, image(30, 20, `/ColorSpace ${number + 30} 0 R`)],
                [number + 30, `[/ICCBased ${number + 40} 0 R]`],
                [number + 40, stream("a profile", "/N 3")],
            ]),
        ),
    });
    const { glint, page } = await smaller(file, (page) => page.fill("Pictures", -1));
    await page.press("Save");
    assert.equal((await imagesIn(glint.bytes(SMALLER))).length, 1);
    const names = await reading(glint.bytes(SMALLER), ({ pages }) =>
        Promise.all(pages.map(async ({ ref }) => (await dictOf(ref))?.has("Resources"))),
    );
    assert.deepEqual(names, [true, true, true, true]);
});

test("it says how small the file gets, and that is what it gets", async () => {
    const file = book(1, { page: () => drawn("/P 20 0 R"), objects: { 20: image(200, 100) } });
    const { glint, page } = await smaller(file);
    const told = barsOn(page);
    await page.press("Save");
    assert.deepEqual(told, { Before: file.length, After: glint.bytes(SMALLER).length });
    assert.deepEqual(page.notices, ["“Scan (smaller).pdf” is written"]);
});

test("before anything is done, it shows what takes the room", async () => {
    const objects = {
        3: "<</Type/Font/Subtype/TrueType/BaseFont/A/FontDescriptor 23 0 R>>",
        20: image(20, 10),
        23: "<</Type/FontDescriptor/FontName/A/FontFile2 24 0 R>>",
        24: stream("f".repeat(700), "/Length1 700"),
        101: stream("BT (Page 1) Tj ET"),
    };
    const file = book(1, { page: () => drawn("/P 20 0 R"), objects });
    const glint = await desk({ files: { [FILE]: file } });
    const page = await glint.run("Make smaller…", FILE);
    assert.deepEqual(barsOn(page), {
        Pictures: 600,
        Fonts: 700,
        "Text and drawings": 17,
        "Everything else": file.length - 1317,
    });
});

test("a photo that was held on its side isn't turned twice", async () => {
    // A PDF doesn't look at what the photo says of that, so Glint isn't to see it.
    assert.deepEqual(await bareJpeg(new Uint8Array(jpegHeld(6))), JPEG);
    assert.deepEqual(await bareJpeg(new Uint8Array(jpegWith(0xe2, "ICC_PROFILE\0\x01\x01what its colors are"))), JPEG);
    // This one says how its colors are to be read.
    const byAdobe = jpegWith(0xee, "Adobe\0d\0\0\0\0\x01");
    assert.deepEqual(await bareJpeg(new Uint8Array(byAdobe)), byAdobe);
});

test("a photo that gets clearer step by step keeps all of its steps", async () => {
    // In the data of a step, a 0 or a mark without a length follows each byte of 255. Tables can have the end mark.
    const step = "\xff\xda\0\x08\x01\x01\0\0\x3f\0ab\xff\0\xd9\xff\xd0cd";
    const photo = `\xff\xd8${step}\xff\xc4\0\x06\xff\xd9\xff\xd9${step}\xff\xff\xd9`;
    assert.deepEqual(await bareJpeg(toBytes(`${photo}\xff\xd8 and another one \xff\xd9`)), toBytes(photo));
    // Without an end, nothing says what doesn't belong to it. The second one ends within the length of a table.
    for (const cutOff of [photo.slice(0, 30), "\xff\xd8\xff\xdb\0\x03a\xff\xc4\0"].map(toBytes)) {
        assert.deepEqual(await bareJpeg(cutOff), cutOff);
    }
});
