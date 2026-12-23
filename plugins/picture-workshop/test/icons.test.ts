// "Make icons…": the bytes of an icon as Windows reads them, and the files that a website needs.

import assert from "node:assert/strict";
import { test } from "node:test";
import { bitmap, ico } from "../making/ico.ts";
import { drawn, putOn, workshop } from "./workshop.ts";

const LOGO = "D:\\Site\\Logo.png";

/** The page of the command for a logo of this size. */
async function making(width: number, height: number) {
    const glint = await workshop({ files: { [LOGO]: { width, height } } });
    return { glint, page: await glint.run("Make icons…", LOGO) };
}

/** What the list at the beginning of an icon says of its pictures. */
function entries(file: Uint8Array) {
    const view = new DataView(file.buffer, file.byteOffset, file.length);
    return Array.from({ length: view.getUint16(4, true) }, (_, number) => {
        const at = 6 + number * 16;
        const [length, begin] = [view.getUint32(at + 8, true), view.getUint32(at + 12, true)];
        return { side: view.getUint8(at) || 256, begin, bytes: file.subarray(begin, begin + length) };
    });
}

test("a bitmap in an icon stands on its head, has blue first, and marks where one can see through it", () => {
    const [red, green, blue, nothing] = [
        [255, 0, 0, 255],
        [0, 255, 0, 255],
        [0, 0, 255, 128],
        [9, 9, 9, 0],
    ];
    const pixels = { data: new Uint8ClampedArray([red, green, blue, nothing].flat()), width: 2, height: 2 };
    const file = bitmap(pixels);
    // How long the head is, the width, the height with that of the mask, 1 plane, 32 bits, and how many bytes follow.
    const head = [...[40, 0], ...[2, 0], ...[4, 0], 1, 32, ...[0, 0], ...[24, 0], ...Array(8).fill(0)];
    assert.deepEqual([...new Uint16Array(file.buffer, 0, 20)], head);
    assert.deepEqual([...file.subarray(40, 56)], [255, 0, 0, 128, 9, 9, 9, 0, 0, 0, 255, 255, 0, 255, 0, 255]);
    assert.deepEqual([...file.subarray(56)], [0b0100_0000, 0, 0, 0, 0, 0, 0, 0]);
});

test("the rows of the mask have whole groups of four bytes", () => {
    const side = 33;
    const { length } = bitmap({ data: new Uint8ClampedArray(side * side * 4), width: side, height: side });
    assert.equal(length, 40 + side * side * 4 + side * 8);
});

test("the pictures of an icon stand one after another, and 256 is written as 0", () => {
    const file = ico([
        { side: 16, bytes: new Uint8Array([1, 2, 3]) },
        { side: 256, bytes: new Uint8Array([4]) },
    ]);
    assert.deepEqual([...file.subarray(0, 6)], [0, 0, 1, 0, 2, 0]);
    // The sides of the second one, 1 plane, 32 bits, 1 byte, and where that is.
    assert.deepEqual([...file.subarray(22, 38)], [0, 0, 0, 0, 1, 0, 32, 0, ...[1, 0, 0, 0], ...[41, 0, 0, 0]]);
    assert.deepEqual(
        entries(file).map(({ side, begin, bytes }) => [side, begin, ...bytes]),
        [
            [16, 38, 1, 2, 3],
            [256, 41, 4],
        ],
    );
});

test("the icon for Windows has every size that Windows asks for, each made from the large picture", async () => {
    const { glint, page } = await making(1000, 1000);
    await page.fill("Icons for a website", false);
    await page.press("Make the icons");
    const pictures = entries(glint.bytes("D:\\Site\\Logo.ico"));
    assert.deepEqual(
        pictures.map(({ side }) => side),
        [16, 20, 24, 30, 32, 36, 40, 48, 60, 64, 72, 80, 96, 256],
    );
    const large = JSON.parse(new TextDecoder().decode(pictures.at(-1)?.bytes));
    assert.deepEqual([large.as, large.steps], ["png", [{ resize: [256, 256] }, { sharpen: 20 }]]);
    assert.deepEqual([page.isOpen, page.notices], [false, ["“Logo.ico” is made"]]);
});

test("a website gets its files by the names that browsers and phones know, and the lines for its pages", async () => {
    const { glint, page } = await making(1000, 1000);
    await page.fill("Icon for Windows", false);
    await page.fill("Color behind them on phones", "#102030");
    await page.press("Make the icons");
    const folder = "D:\\Site\\Logo icons\\";
    const names = glint.paths.filter((path) => path.startsWith(folder)).map((path) => path.slice(folder.length));
    assert.deepEqual(names.sort(), [
        "android-chrome-192x192.png",
        "android-chrome-512x512.png",
        "apple-touch-icon.png",
        "favicon-16x16.png",
        "favicon-32x32.png",
        "favicon.ico",
        "maskable-icon-512x512.png",
        "site.webmanifest",
    ]);
    for (const [name, side] of names.flatMap((name) => [...name.matchAll(/^.+-(\d+)x\d+\.png$/g)])) {
        const [{ resize }] = drawn(glint, folder + name).steps ?? [{}];
        assert.deepEqual(resize, [Number(side), Number(side)], name);
    }
    // An iPhone puts black behind what is see-through, so the picture is on a ground there.
    assert.equal(putOn(drawn(glint, `${folder}apple-touch-icon.png`)).length, 1);
    const manifest = JSON.parse(glint.text(`${folder}site.webmanifest`));
    assert.deepEqual([manifest.name, manifest.background_color, manifest.icons.length], ["Logo", "#102030", 3]);

    await page.press("Copy the lines");
    const linked = [...glint.copied[0].matchAll(/href="\/([^"]+)"/g)].map(([, name]) => name);
    assert.ok(linked.length === 5 && linked.every((name) => names.includes(name)));
});

test("what Android cuts off is only ground", async () => {
    const { glint, page } = await making(1000, 1000);
    await page.press("Make the icons");
    const icon = drawn(glint, "D:\\Site\\Logo icons\\maskable-icon-512x512.png");
    const [[{ steps = [] }, x, y]] = putOn(icon);
    const [side = 0] = steps[0].resize ?? [];
    // Its corners are within the circle of 80 % that always stays.
    assert.ok(Math.hypot(side, side) <= 512 * 0.8 && side > 285);
    assert.deepEqual([x, y], [111, 111]);
});

test("a picture that isn't square keeps its shape, or loses its edges", async () => {
    const { glint, page } = await making(1000, 500);
    await page.press("Make the icons");
    const icon = drawn(glint, "D:\\Site\\Logo icons\\favicon-32x32.png");
    const [[{ steps = [] }, x, y]] = putOn(icon);
    assert.deepEqual([icon.steps?.[0], steps[0], x, y], [{ resize: [32, 32] }, { resize: [32, 16] }, 0, 8]);

    const again = await glint.run("Make icons…", LOGO);
    await again.fill("It isn't square", "cut");
    await again.fill("Icon for Windows", false);
    await again.press("Make the icons");
    const cut = glint.paths.filter((path) => path.endsWith("favicon-32x32.png")).at(-1) ?? "";
    assert.deepEqual(drawn(glint, cut).steps?.slice(0, 2), [{ crop: [250, 0, 500, 500] }, { resize: [32, 32] }]);
});

test("a small picture is told to give soft icons", async () => {
    const { page } = await making(64, 64);
    assert.match(page.texts.join(), /only 64 pixels/);
});
