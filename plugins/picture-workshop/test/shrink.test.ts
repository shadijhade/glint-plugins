// "Make smaller…": it finds the best quality below a size, and only then takes pixels away.

import assert from "node:assert/strict";
import { test } from "node:test";
import { bestBelow, largestBelow } from "../making/below.ts";
import { isSeenThrough } from "../making/formats.ts";
import { drawn, workshop } from "./workshop.ts";

/** An encoder whose files grow with the pixels and with the quality, and how often it was asked. */
function encoder(whole: number) {
    const asked: [part: number, quality: number][] = [];
    const encode = async (part: number, quality: number) => {
        asked.push([part, quality]);
        return new Uint8Array(Math.round(whole * part ** 2 * (quality / 100) ** 3));
    };
    return { asked, encode };
}

test("a picture keeps its pixels when a lower quality is enough, and that is the best one below the size", async () => {
    const { asked, encode } = encoder(1_000_000);
    const found = await bestBelow(500_000, 0.1, encode);
    assert.deepEqual([found?.part, found?.quality], [1, 79]);
    assert.ok((await encode(1, 80)).length > 500_000);
    assert.ok(asked.length < 10);
});

test("where no quality is enough, it loses as few pixels as it has to", async () => {
    const { encode } = encoder(10_000_000);
    const found = await bestBelow(500_000, 0.1, encode);
    assert.ok(found && found.bytes.length <= 500_000 && found.bytes.length > 450_000);
    assert.ok(found.part < 0.4 && found.part > 0.35);
});

test("it gives up when a picture would get too small to be seen", async () => {
    const stubborn = async () => new Uint8Array(10_000);
    assert.equal(await largestBelow(5_000, 0.01, stubborn), undefined);
});

test("it doesn't give up before a picture is as small as it may get", async () => {
    // These bytes suggest that less than a half has to be left.
    const encode = async (part: number) => new Uint8Array(part > 0.5 ? 25_000 : 4_000);
    assert.equal((await largestBelow(5_000, 0.5, encode))?.part, 0.5);
});

test("a tiny picture in a large file keeps its pixels", async () => {
    const files = { "D:\\Icon.bmp": { data: new Uint8Array(50_000), width: 24, height: 16 } };
    const page = await (await workshop({ files })).run("Make smaller…", "D:\\Icon.bmp");
    await page.fill("Below", 10);
    await page.press("Make 1 picture smaller");
    assert.equal(page.rows[0][3], "24 × 16, quality 95%");
});

test("only pictures above the size become smaller, as a JPEG unless one can see through them", async () => {
    const large = new Uint8Array(900_000);
    const glint = await workshop({
        files: {
            "D:\\Photo.bmp": { data: large, width: 800, height: 600 },
            "D:\\Logo.png": { data: large, width: 800, height: 600 },
            "D:\\Small.jpg": { data: large.subarray(0, 400_000), width: 800, height: 600 },
        },
    });
    const page = await glint.run("Make smaller…", "D:\\Photo.bmp", "D:\\Logo.png", "D:\\Small.jpg");
    assert.equal(page.rows[2][3], "Is below that already");
    await page.press("Make 2 pictures smaller");

    const photo = drawn(glint, "D:\\Photo small.jpg");
    assert.deepEqual([photo.as, photo.quality, photo.steps], ["jpeg", 95, undefined]);
    // All pixels in a test are half see-through.
    assert.equal(drawn(glint, "D:\\Logo small.png").as, "png");
    assert.ok(!glint.paths.includes("D:\\Small small.jpg"));
    assert.equal(page.rows[0][3], "800 × 600, quality 95%");
    assert.deepEqual(page.buttons, ["Close"]);
});

test("it says that of a picture that moves only the first is left", async () => {
    const files = { "D:\\Cat.gif": { data: new Uint8Array(900_000), width: 500, height: 400, pages: 30 } };
    const page = await (await workshop({ files })).run("Make smaller…", "D:\\Cat.gif");
    await page.press("Make 1 picture smaller");
    assert.match(page.rows[0][3], /, only the first of 30 pictures$/);
});

test("one place through which one can see is enough, but not what only looks like one after making it smaller", () => {
    const isSeen = (...solid: number[]) => {
        const data = new Uint8ClampedArray(solid.flatMap((solid) => [0, 0, 0, solid]));
        return isSeenThrough({ data, width: solid.length, height: 1 });
    };
    assert.deepEqual([isSeen(255, 251, 255), isSeen(255, 255, 0), isSeen(255, 100, 255)], [false, true, true]);
});

test("the size is there the next time", async () => {
    const files = { "D:\\Photo.jpg": { data: new Uint8Array(50_000), width: 800, height: 600 } };
    const glint = await workshop({ files });
    const page = await glint.run("Make smaller…", "D:\\Photo.jpg");
    await page.fill("Below", 20);
    await page.press("Make 1 picture smaller");
    assert.equal((await glint.run("Make smaller…", "D:\\Photo.jpg")).fields.Below, 20);
});
