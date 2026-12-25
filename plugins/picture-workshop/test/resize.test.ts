// "Resize and convert…", as the person sees it and in what it writes.

import assert from "node:assert/strict";
import { test } from "node:test";
import { ratioOf } from "../making/recipe.ts";
import { drawn, untilThereIs, workshop } from "./workshop.ts";

const CAT = "D:\\Photos\\Cat.JPG";
const DOG = "D:\\Photos\\Dog.webp";

const PHOTOS = { [CAT]: { width: 4000, height: 3000 }, [DOG]: { width: 1000, height: 1000 } };

/** Glint with one photo of 4000 × 3000 pixels, and the page of the command for it. */
async function resizingCat(stored?: Record<string, unknown>) {
    const glint = await workshop({ files: { [CAT]: PHOTOS[CAT] }, stored });
    return { glint, page: await glint.run("Resize and convert…", CAT) };
}

test("each picture is written beside the old one, never larger than it was", async () => {
    const glint = await workshop({ files: PHOTOS });
    const page = await glint.run("Resize and convert…", CAT, DOG);
    assert.equal(page.title, "Resize and convert 2 pictures");
    assert.equal(page.facts["New file"], "Cat small.jpg");

    await page.press("Make 2 pictures");
    const cat = drawn(glint, "D:\\Photos\\Cat small.jpg");
    assert.deepEqual([cat.as, cat.quality, cat.file, cat.steps], ["jpeg", 85, CAT, [{ resize: [1920, 1440] }]]);
    // Glint writes no WebP. A PNG keeps all that is in one.
    const dog = drawn(glint, "D:\\Photos\\Dog small.png");
    assert.deepEqual([dog.as, dog.file, dog.steps], ["png", DOG, undefined]);
    assert.deepEqual([page.isOpen, page.notices], [false, ["2 pictures are made"]]);
});

test("a shape cuts off the edges on both sides, and leaves the pixels in between as they are", async () => {
    const { glint, page } = await resizingCat();
    await page.fill("Size", "same");
    await page.fill("Shape", "1:1");
    await page.press("Make the picture");
    assert.deepEqual(drawn(glint, "D:\\Photos\\Cat small.jpg").steps, [{ crop: [500, 0, 3000, 3000] }]);
});

test("what stays of a picture whose edges are cut off can be chosen", async () => {
    const shapes = { "9:16": "start", "16:9": "end" };
    const crops = [];
    for (const [shape, stays] of Object.entries(shapes)) {
        const { glint, page } = await resizingCat();
        await page.fill("Size", "same");
        await page.fill("Shape", shape);
        await page.fill("What stays", stays);
        await page.press("Make the picture");
        crops.push(drawn(glint, "D:\\Photos\\Cat small.jpg").steps);
    }
    assert.deepEqual(crops, [[{ crop: [0, 0, 1688, 3000] }], [{ crop: [0, 750, 4000, 2250] }]]);
});

test("a picture becomes larger only when that is wanted", async () => {
    const { page } = await resizingCat();
    await page.fill("Pixels", 8000);
    assert.match(page.facts.After, /^4000 × 3000,/);
    await page.fill("Enlarge small pictures", true);
    assert.match(page.facts.After, /^8000 × 6000,/);
});

test("light, contrast and color can each be changed alone", async () => {
    const { glint, page } = await resizingCat();
    await page.fill("Size", "percent");
    await page.fill("Percent", 50);
    await page.fill("Contrast", 20);
    await page.press("Make the picture");
    assert.deepEqual(drawn(glint, "D:\\Photos\\Cat small.jpg").steps, [
        { resize: [2000, 1500] },
        { adjust: [0, 20, 0] },
    ]);
});

test("a picture on a ground is all there, and the new one is as large as was asked for", async () => {
    const { glint, page } = await resizingCat();
    await page.fill("Shape", "other");
    await page.fill("Width to height", "2 x 1");
    await page.fill("To get there", "ground");
    await page.fill("Color of the ground", "#ff0000");
    await page.fill("Pixels", 1000);
    await page.press("Make the picture");
    assert.deepEqual(drawn(glint, "D:\\Photos\\Cat small.jpg").steps, [
        { resize: [667, 500] },
        { on: [1000, 500, "#ff0000"] },
    ]);
});

test("the width is that of the picture as it stands after it was turned", async () => {
    const { glint, page } = await resizingCat();
    await page.fill("Turn", 90);
    await page.fill("Size", "width");
    await page.fill("Pixels", 300);
    await page.fill("Sharpness", 30);
    await page.fill("New names", "{name} {width}x{height}");
    assert.equal(page.facts["New file"], "Cat 300x400.jpg");
    await page.press("Make the picture");
    assert.deepEqual(drawn(glint, "D:\\Photos\\Cat 300x400.jpg").steps, [
        { turn: 90 },
        { resize: [300, 400] },
        { sharpen: 30 },
    ]);
});

test("see-through places get the ground's color in a format that has none", async () => {
    const glint = await workshop({ files: { "D:\\logo.png": { width: 100, height: 50 } } });
    const page = await glint.run("Resize and convert…", "D:\\logo.png");
    await page.fill("Format", "jpg");
    await page.press("Make the picture");
    assert.deepEqual(drawn(glint, "D:\\logo small.jpg").steps, [{ on: [100, 50, "#ffffff"] }]);
});

test("one that is broken doesn't stop the others, and is named at the end", async () => {
    const broken = "D:\\Photos\\Broken.png";
    const glint = await workshop({ files: { ...PHOTOS, [broken]: "no picture" } });
    const page = await glint.run("Resize and convert…", broken, CAT, DOG);
    assert.match(page.texts.join(), /it is no picture/);
    await page.press("Make 3 pictures");
    assert.ok(page.texts.includes("2 of 3 pictures are made"));
    assert.deepEqual(
        page.rows.map(([name]) => name),
        ["Broken.png"],
    );
    assert.ok(page.isOpen && glint.paths.includes("D:\\Photos\\Dog small.png"));
});

test("one that would get larger than Glint's pictures can be is said to be, and doesn't stop the others", async () => {
    const large = "D:\\Photos\\Large.jpg";
    const glint = await workshop({ files: { [large]: { width: 8000, height: 6000 }, [CAT]: PHOTOS[CAT] } });
    const page = await glint.run("Resize and convert…", large, CAT);
    await page.fill("Size", "percent");
    await page.fill("Percent", 400);
    assert.match(page.texts.join(), /can't be that large/);
    await page.press("Make 2 pictures");
    assert.ok(page.texts.includes("1 of 2 pictures are made"));
    assert.deepEqual(page.rows, [["Large.jpg", "It can't be that large"]]);
});

test("it says that only the first of several pages is in the new file, but says that of no raw photo", async () => {
    const [scan, raw] = ["D:\\Scan.tif", "D:\\Photo.cr2"];
    const files = { [scan]: { ...PHOTOS[CAT], pages: 12 }, [raw]: { ...PHOTOS[CAT], pages: 4 } };
    const page = await (await workshop({ files })).run("Resize and convert…", scan, raw);
    assert.match(page.texts.join(), /Only the first of its 12 pictures/);
    await page.fill("Picture", raw);
    assert.deepEqual(page.texts, []);
});

test("another picture can be looked at while the first one is still on its way", async () => {
    // In a test, what is written of a picture with such a name takes longest to come.
    const slow = `D:\\Photos\\${"slow ".repeat(1_000)}.jpg`;
    const glint = await workshop({ files: { [slow]: PHOTOS[CAT], [DOG]: PHOTOS[DOG] } });
    const page = glint.begin("Resize and convert…", slow, DOG);
    await untilThereIs("Picture", page);
    await page.fill("Picture", DOG);
    await page.done;
    assert.equal(page.facts["New file"], "Dog small.png");
    assert.match(page.facts.Before, /^1000 × 1000/);
});

test("when it is stopped, the page says how many pictures there are by then", async () => {
    const paths = Array.from({ length: 9 }, (_, number) => `D:\\Photos\\${number}.jpg`);
    const glint = await workshop({ files: Object.fromEntries(paths.map((path) => [path, PHOTOS[CAT]])) });
    const page = await glint.run("Resize and convert…", ...paths);
    page.stop(({ done }) => done === 2);
    await page.press("Make 9 pictures");
    assert.equal(glint.paths.filter((path) => path.endsWith(" small.jpg")).length, 2);
    assert.deepEqual(page.texts, ["2 of 9 pictures are made"]);
});

test("after a stop only those are made that are left, and each has the number it would have had", async () => {
    const paths = Array.from({ length: 9 }, (_, number) => `D:\\Photos\\${"abcdefghi"[number]}.jpg`);
    const glint = await workshop({ files: Object.fromEntries(paths.map((path) => [path, PHOTOS[CAT]])) });
    const page = await glint.run("Resize and convert…", ...paths);
    await page.fill("names", "Trip {number}");
    page.stop(({ done }) => done === 5);
    await page.press("Make 9 pictures");
    await page.press("Make 4 pictures");
    const made = glint.paths.filter((path) => path.includes("Trip"));
    assert.deepEqual(
        made.toSorted(),
        paths.map((_, at) => `D:\\Photos\\Trip ${at + 1}.jpg`),
    );
    assert.ok(!page.isOpen);
});

test("with other settings all are made anew after a stop", async () => {
    const paths = Array.from({ length: 9 }, (_, number) => `D:\\Photos\\${number}.jpg`);
    const glint = await workshop({ files: Object.fromEntries(paths.map((path) => [path, PHOTOS[CAT]])) });
    const page = await glint.run("Resize and convert…", ...paths);
    page.stop(({ done }) => done === 2);
    await page.press("Make 9 pictures");
    await page.fill("Format", "png");
    assert.deepEqual([page.texts, page.buttons.includes("Make 9 pictures")], [[], true]);
    await page.press("Make 9 pictures");
    assert.equal(glint.paths.filter((path) => path.endsWith(" small.png")).length, 9);
});

test("the last settings are there the next time, and those with a name whenever they are wanted", async () => {
    const { glint, page } = await resizingCat();
    await page.fill("Size", "percent");
    await page.fill("Percent", 25);
    await page.press("Keep these settings…");
    await page.fill("Keep these settings as", "For Ada");
    await page.press("Keep");
    await page.fill("Percent", 50);
    await page.press("Make the picture");

    const again = await glint.run("Resize and convert…", CAT);
    assert.equal(again.fields.Percent, 50);
    await again.fill("Settings", "For Ada");
    assert.equal(again.fields.Percent, 25);
    await again.press("Forget “For Ada”");
    assert.ok(!("Settings" in again.fields));
});

test("a name that Windows doesn't take is said before anything is written", async () => {
    const { page } = await resizingCat();
    await page.fill("New names", "{name}: small");
    const [button] = page.blocks.at(-1).buttons;
    assert.equal(button.off, true);
    assert.match(JSON.stringify(page.blocks), /The name of a file can't have : in it/);
});

test("numbers in the names have zeros, and signs in the old name stay what they are", async () => {
    const paths = Array.from({ length: 10 }, (_, number) => `D:\\{number} $& ${number}.jpg`);
    const glint = await workshop({ files: Object.fromEntries(paths.map((path) => [path, PHOTOS[CAT]])) });
    const page = await glint.run("Resize and convert…", ...paths);
    await page.fill("New names", "{number} {name}");
    await page.press("Make 10 pictures");
    assert.ok(glint.paths.includes("D:\\01 {number} $& 0.jpg"));
    assert.ok(glint.paths.includes("D:\\10 {number} $& 9.jpg"));
});

test("a word in braces that stands for nothing stays in the names as it was typed", async () => {
    const { glint, page } = await resizingCat();
    await page.fill("New names", "{name} {size} {constructor}");
    await page.press("Make the picture");
    assert.deepEqual(glint.paths, [CAT, "D:\\Photos\\Cat {size} {constructor}.jpg"]);
});

test("a shape is read as people write it", () => {
    assert.deepEqual(["4:3", "1,5 x 1", "16/9"].map(ratioOf), [4 / 3, 1.5, 16 / 9]);
    assert.deepEqual(["", "4", "0:1", "1:0", "a:b"].map(ratioOf), Array(5).fill(undefined));
});
