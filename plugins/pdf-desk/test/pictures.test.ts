// "Pictures to PDF…": one picture on each page, with nothing of it lost.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "glint/test";
import { gathered } from "../pdf/bytes.ts";
import { contentOf } from "../pdf/content.ts";
import { deflated, unpacked, withPngFilters } from "../pdf/filters.ts";
import { dictOfPage } from "../pdf/pages.ts";
import { dictIn, listIn, nameIn, numberIn, numbersIn, streamIn, type Dict } from "../pdf/values.ts";
import { drawing, JPEG, jpegHeld, jpegOf, jpegWith, PNG, PNG_PALETTE, PNG_SEE_THROUGH, pngOf } from "./drawing.ts";
import { assertSound, bytesOf, desk, reading, textIn } from "./making.ts";

/** The pixels of the PNGs: red, green and blue of each. */
const COLORS = Uint8Array.of(0, 0, 7, 60, 0, 7, 120, 0, 7, 180, 0, 7, 0, 100, 7, 60, 100, 7, 120, 100, 7, 180, 100, 7);

/** Makes a PDF of pictures with these bytes, as the person sets it on the page. */
async function made(pictures: Record<string, Uint8Array>, set: (page: Page) => Promise<void> = async () => {}) {
    const files = Object.fromEntries(
        Object.entries(pictures).map(([name, data]) => [`C:\\${name}`, { data, width: 40, height: 30 }]),
    );
    const glint = await desk({ files });
    const page = await glint.run("Pictures to PDF…", ...Object.keys(files));
    await page.fill("Name of the new file", "New");
    await set(page);
    await page.press("Make the PDF");
    await assertSound(glint.bytes("C:\\New.pdf"));
    return glint.bytes("C:\\New.pdf");
}

/** What is on each page: how large it is, how its picture is placed, and the picture. */
const pagesIn = (bytes: Uint8Array) =>
    reading(bytes, ({ pages }) =>
        Promise.all(
            pages.map(async (page) => {
                const dict = await dictOfPage(page);
                const image = await streamIn(await dictIn(await dictIn(dict, "Resources"), "XObject"), "Picture");
                assert.ok(image, "there is no picture on the page");
                const [, matrix = ""] = /^q ([-\d. ]+) cm \/Picture Do Q/.exec(textIn(await contentOf(dict))) ?? [];
                const mask = await streamIn(image.dict, "SMask");
                return {
                    box: (await numbersIn(dict, "MediaBox")).slice(2),
                    matrix: matrix.split(" ").map(Number),
                    about: await aboutOf(image.dict),
                    bytes: await gathered(image.parts()),
                    image,
                    solid: mask && (await unpacked(mask)),
                };
            }),
        ),
    );

async function aboutOf(dict: Dict) {
    const [width, height, bits] = await Promise.all(
        ["Width", "Height", "BitsPerComponent"].map((key) => numberIn(dict, key)),
    );
    const [space = null] = await listIn(dict, "ColorSpace");
    return [
        width,
        height,
        bits,
        (await nameIn(dict, "ColorSpace")) ?? (await nameIn(new Map([["", space]]), "")),
        await nameIn(dict, "Filter"),
    ];
}

test("a JPEG goes in byte for byte, on a page as large as it says it is", async () => {
    const [page] = await pagesIn(await made({ "a.jpg": JPEG }));
    assert.deepEqual(page.bytes, JPEG);
    assert.deepEqual(page.about, [8, 4, 8, "DeviceRGB", "DCTDecode"]);
    // There are 144 pixels to an inch, which has 72 points.
    assert.deepEqual(
        [page.box, page.matrix],
        [
            [4, 2],
            [4, 0, 0, 2, 0, 0],
        ],
    );
});

test("a photo that was taken with the camera on its side stands upright, and its bytes stay as they are", async () => {
    // Where the corners of the stored picture come to: its lower left one, the lower right one, and the upper left one.
    const cornersFor: Record<number, number[][]> = {
        1: [
            [0, 0],
            [4, 0],
            [0, 2],
        ],
        2: [
            [4, 0],
            [0, 0],
            [4, 2],
        ],
        3: [
            [4, 2],
            [0, 2],
            [4, 0],
        ],
        4: [
            [0, 2],
            [4, 2],
            [0, 0],
        ],
        5: [
            [2, 4],
            [2, 0],
            [0, 4],
        ],
        6: [
            [0, 4],
            [0, 0],
            [2, 4],
        ],
        7: [
            [0, 0],
            [0, 4],
            [2, 0],
        ],
        8: [
            [2, 0],
            [2, 4],
            [0, 0],
        ],
    };
    for (const [orientation, corners] of Object.entries(cornersFor)) {
        const jpeg = jpegHeld(Number(orientation));
        const [{ bytes, box, matrix }] = await pagesIn(await made({ "a.jpg": jpeg }));
        const [a, b, c, d, e, f] = matrix;
        assert.deepEqual(bytes, jpeg);
        assert.deepEqual(box, Number(orientation) > 4 ? [2, 4] : [4, 2]);
        assert.deepEqual(
            [
                [e, f],
                [a + e, b + f],
                [c + e, d + f],
            ],
            corners,
            `when it is held as ${orientation}`,
        );
    }
});

test("a PNG keeps each of its pixels", async () => {
    const [full, palette] = await pagesIn(await made({ "a.png": PNG, "b.png": PNG_PALETTE }));
    assert.deepEqual(full.about, [4, 2, 8, "DeviceRGB", "FlateDecode"]);
    assert.deepEqual(await unpacked(full.image), COLORS);
    assert.deepEqual(palette.about, [4, 2, 2, "Indexed", "FlateDecode"]);
    const [, , last, colors] = await reading(await made({ "b.png": PNG_PALETTE }), async ({ pages }) => {
        const things = await dictIn(await dictIn(await dictOfPage(pages[0]), "Resources"), "XObject");
        return listIn((await streamIn(things, "Picture"))?.dict, "ColorSpace");
    });
    assert.deepEqual([last, colors], [3, Uint8Array.of(120, 100, 7, 0, 100, 7, 120, 0, 7, 0, 0, 7)]);
});

test("where one can see through a PNG, one can in the PDF", async () => {
    const [{ about, image, solid }] = await pagesIn(await made({ "a.png": PNG_SEE_THROUGH }));
    assert.deepEqual(about, [4, 2, 8, "DeviceRGB", "FlateDecode"]);
    assert.deepEqual(await unpacked(image), COLORS);
    assert.deepEqual(solid, Uint8Array.of(0, 50, 100, 255, 255, 255, 1, 2));
});

test("the pages can be of a paper's size, on their side for a wide picture, with a margin", async () => {
    const wide = jpegOf(800, 400);
    const high = jpegOf(300, 600);
    const [first, second] = await pagesIn(
        await made({ "a.jpg": wide, "b.jpg": high }, async (page) => {
            await page.fill("Size of the pages", "a4");
            await page.fill("Margin", 25.4);
        }),
    );
    assert.deepEqual(
        [first.box, second.box],
        [
            [841.89, 595.276],
            [595.276, 841.89],
        ],
    );
    // An inch is left on each side, and it stands in the middle.
    assert.deepEqual(first.matrix, [697.89, 0, 0, 348.945, 72, 123.165]);
    const [width, , , height, left, below] = second.matrix;
    assert.deepEqual([height, below, width * 2, left], [697.89, 72, 697.89, 123.165]);
    const [letter] = await pagesIn(await made({ "b.jpg": high }, (page) => page.fill("Size of the pages", "letter")));
    assert.deepEqual(
        [letter.box, letter.matrix],
        [
            [612, 792],
            [396, 0, 0, 792, 108, 0],
        ],
    );
});

test("a page that is as its picture gets the margin around it", async () => {
    const [page] = await pagesIn(await made({ "a.jpg": JPEG }, (page) => page.fill("Margin", 25.4)));
    assert.deepEqual(
        [page.box, page.matrix],
        [
            [4 + 144, 2 + 144],
            [4, 0, 0, 2, 72, 72],
        ],
    );
});

test("a page isn't larger than a table, whatever a picture says of its size", async () => {
    // 9000 pixels at 144 to an inch would be more than one and a half meters.
    const [page] = await pagesIn(await made({ "a.jpg": jpegOf(9000, 4500) }));
    assert.deepEqual(page.box, [841.89, 420.945]);
});

test("the pictures come in the order in which the person puts them, without those taken out", async () => {
    const pictures = { "1.jpg": jpegOf(1, 9), "2.jpg": jpegOf(2, 9), "3.jpg": jpegOf(3, 9), "4.jpg": jpegOf(4, 9) };
    const bytes = await made(pictures, async (page) => {
        await page.order(3, 0, 1, 2);
        await page.tick(0);
        await page.choose("Take out", 1);
        assert.deepEqual(Object.values(page.ticked), [[0]]);
        assert.deepEqual(
            page.tiles.map(({ title }) => title),
            ["4.jpg", "2.jpg", "3.jpg"],
        );
    });
    assert.deepEqual(
        (await pagesIn(bytes)).map(({ about: [width] }) => width),
        [4, 2, 3],
    );
});

test("a picture of another kind goes in without loss, unless a JPEG of it is far smaller", async () => {
    const jpeg = jpegOf(40, 30, { more: 1000 });
    const asked: string[] = [];
    const encode = (png: Uint8Array) => async (type: string) => {
        asked.push(type);
        return new Uint8Array(type === "png" ? png : jpeg);
    };
    const [drawn] = await drawing(encode(PNG), async () => pagesIn(await made({ "a.webp": new Uint8Array(9) })));
    assert.deepEqual(drawn.about, [4, 2, 8, "DeviceRGB", "FlateDecode"]);
    const large = new Uint8Array(4000);
    large.set(PNG);
    const [photo] = await drawing(encode(large), async () => pagesIn(await made({ "a.webp": new Uint8Array(9) })));
    assert.deepEqual([photo.about, photo.bytes], [[40, 30, 8, "DeviceRGB", "DCTDecode"], jpeg]);
    assert.deepEqual(asked, ["jpeg", "png", "jpeg", "png"]);
});

test("a picture's exact colors go along", async () => {
    // Only the name of the kind of color matters here, which stands in bytes 16 to 19.
    const profile = `${" ".repeat(16)}RGB ${"p".repeat(300)}`;
    // It is cut into two parts here, which can come in any order.
    const second = jpegWith(0xe2, `ICC_PROFILE\0\x01\x02${profile.slice(0, 200)}`);
    const jpeg = jpegWith(0xe2, `ICC_PROFILE\0\x02\x02${profile.slice(200)}`, second);
    const packed = await deflated(new Uint8Array(bytesOf(profile)));
    const png = pngOf(8, 2, { iCCP: bytesOf(`mine\0\0${textIn(packed)}`), IDAT: packed });
    const profiles = await reading(await made({ "a.jpg": jpeg, "a.png": png }), ({ pages }) =>
        Promise.all(
            pages.map(async (page) => {
                const things = await dictIn(await dictIn(await dictOfPage(page), "Resources"), "XObject");
                const [, about = null] = await listIn((await streamIn(things, "Picture"))?.dict, "ColorSpace");
                const found = await streamIn(new Map([["", about]]), "");
                return found && [await numberIn(found.dict, "N"), textIn((await unpacked(found)) ?? new Uint8Array())];
            }),
        ),
    );
    assert.deepEqual(profiles, [
        [3, profile],
        [3, profile],
    ]);
    // One for other colors than the picture has would make a mess of it.
    const [grey] = await pagesIn(
        await made({ "a.jpg": jpegWith(0xe2, `ICC_PROFILE\0\x01\x01${profile.replace("RGB ", "GRAY")}`) }),
    );
    assert.equal(grey.about[3], "DeviceRGB");
});

test("a JPEG for print has its colors the way round that its program wrote them", async () => {
    const inks = jpegOf(8, 4, { colors: 4 });
    const [plain, byAdobe] = await pagesIn(
        await made({ "a.jpg": inks, "b.jpg": jpegWith(0xee, "Adobe\0\x64\0\0\0\0\0", inks) }),
    );
    assert.deepEqual([plain.about[3], byAdobe.about[3]], ["DeviceCMYK", "DeviceCMYK"]);
    assert.deepEqual(
        [plain.image.dict.has("Decode"), byAdobe.image.dict.get("Decode")],
        [false, [1, 0, 1, 0, 1, 0, 1, 0]],
    );
});

test("a picture is as large as it says, for an inch or a centimeter, in its EXIF or before that", async () => {
    // Without the part that nearly every JPEG begins with, which is behind the first two bytes and 18 long.
    const bare = Uint8Array.of(...JPEG.subarray(0, 2), ...JPEG.subarray(20));
    // The numbers here begin with their last byte. It says 200 / 2 pixels to each of its units.
    const exif = (unit: string) => {
        const entries = `\x1a\x01\x05\0\x01\0\0\0\x26\0\0\0\x28\x01\x03\0\x01\0\0\0${unit}\0\0\0`;
        return jpegWith(0xe1, `Exif\0\0II*\0\x08\0\0\0\x02\0${entries}\0\0\0\0\xc8\0\0\0\x02\0\0\0`, bare);
    };
    const inCentimeters = JPEG.slice();
    inCentimeters[13] = 2;
    const pictures = { "1.jpg": exif("\x02"), "2.jpg": exif("\x03"), "3.jpg": inCentimeters, "4.jpg": bare };
    const pages = await pagesIn(await made(pictures));
    const rounded = (points: number) => Math.round(points * 1000) / 1000;
    const densities = [100, 254, 144 * 2.54, 96];
    assert.deepEqual(
        pages.map(({ box }) => box),
        densities.map((density) => [rounded((8 * 72) / density), rounded((4 * 72) / density)]),
    );
});

test("a PNG with 16 bits for each value keeps them, also those that say how solid it is", async () => {
    // Four pixels in two rows: two bytes each for red, green, blue and how solid.
    const values = Uint8Array.from({ length: 4 * 2 * 8 }, (_, at) => at * 3);
    const rows = await deflated(withPngFilters(values, 32, 8, Uint8Array.of(1, 4)));
    const [{ about, image, solid }] = await pagesIn(await made({ "a.png": pngOf(16, 6, { IDAT: rows }) }));
    assert.deepEqual(about, [4, 2, 16, "DeviceRGB", "FlateDecode"]);
    assert.deepEqual(
        await unpacked(image),
        values.filter((_, at) => at % 8 < 6),
    );
    assert.deepEqual(
        solid,
        values.filter((_, at) => at % 8 >= 6),
    );
});

test("a PNG of a kind that PDF doesn't have goes through Glint", async () => {
    const packed = await deflated(new Uint8Array(26));
    const kinds = {
        "one color stands for nothing": pngOf(8, 2, { tRNS: new Uint8Array(6), IDAT: packed }),
        "it gets clearer while it loads": pngOf(8, 2, { IDAT: packed }, true),
        "its palette is missing": pngOf(8, 3, { IDAT: packed }),
        "its palette ends within a color": pngOf(8, 3, { PLTE: new Uint8Array(7), IDAT: packed }),
        "its palette is empty": pngOf(8, 3, { PLTE: new Uint8Array(), IDAT: packed }),
        "its values have no bits": pngOf(0, 2, { IDAT: packed }),
        "its values have a single bit, where only whole bytes can be": pngOf(1, 6, { IDAT: packed }),
        "it is packed in a way that no PNG is": pngOf(8, 2, { IDAT: packed }).with(26, 1),
        "there is no picture in it": pngOf(8, 2, {}),
        "it is cut off": PNG.slice(0, -20),
    };
    for (const [kind, png] of Object.entries(kinds)) {
        const encode = async (type: string) => new Uint8Array(type === "png" ? PNG_PALETTE : JPEG);
        const [page] = await drawing(encode, async () => pagesIn(await made({ "a.png": png })));
        // Two bits for each value: that is the picture which Glint made of it, and not the PNG itself.
        assert.deepEqual(page.about, [4, 2, 2, "Indexed", "FlateDecode"], kind);
    }
});

test("a file that is no picture says so, and nothing is written", async () => {
    const glint = await desk({ files: { "C:\\a.webp": "no picture" } });
    const page = await glint.run("Pictures to PDF…", "C:\\a.webp");
    await assert.rejects(page.press("Make the PDF"), /a\.webp/);
    assert.deepEqual(glint.paths, ["C:\\a.webp"]);
});
