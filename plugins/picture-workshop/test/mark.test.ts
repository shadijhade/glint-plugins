// "Mark…": what the mark is, how large it is on each picture, and where it goes.

import assert from "node:assert/strict";
import { test } from "node:test";
import { cornersOn, sizeOn, type Placing } from "../making/placing.ts";
import { wordStamp } from "../making/stamps.ts";
import { drawn, putOn, stepsOf, untilThereIs, workshop } from "./workshop.ts";

const PHOTO = "D:\\Photos\\Photo.jpg";
const LOGO = "D:\\Photos\\My logo.png";
const PICTURES = { [PHOTO]: { width: 2000, height: 1000 }, [LOGO]: { width: 400, height: 100 } };

const PLACING: Placing = { where: "bottom right", part: 25, distance: 10, solid: 70 };

test("a mark has its own shape, and the same size on pictures of any size", () => {
    const mark = { width: 400, height: 100 };
    assert.deepEqual(sizeOn({ width: 2000, height: 1000 }, mark, 25), { width: 500, height: 125 });
    assert.deepEqual(sizeOn({ width: 200, height: 100 }, mark, 25), { width: 50, height: 13 });
    // On a low picture its height counts.
    assert.deepEqual(sizeOn({ width: 4000, height: 100 }, mark, 50), { width: 200, height: 50 });
});

test("it is as far from both edges as was set", () => {
    const [picture, mark] = [
        { width: 2000, height: 1000 },
        { width: 500, height: 125 },
    ];
    const at = (where: Placing["where"]) => cornersOn(picture, mark, { ...PLACING, where });
    assert.deepEqual(at("top left"), [{ x: 100, y: 100 }]);
    assert.deepEqual(at("bottom right"), [{ x: 1400, y: 775 }]);
    assert.deepEqual(at("middle"), [{ x: 750, y: 438 }]);
});

test("all over, marks stand in rows that are shifted, and none covers another", () => {
    const [picture, mark] = [
        { width: 2000, height: 1000 },
        { width: 300, height: 100 },
    ];
    const corners = cornersOn(picture, mark, { ...PLACING, where: "all over", distance: 5 });
    const rows = Map.groupBy(corners, ({ y }) => y);
    assert.deepEqual(
        Array.from(rows.values(), (row) => row.length),
        [5, 4, 5, 4, 5],
    );
    for (const row of rows.values()) {
        for (const [number, { x }] of row.entries()) assert.ok(number === 0 || x - row[number - 1].x >= mark.width);
    }
    const [first, second] = [...rows.values()];
    assert.equal(second[0].x - first[0].x, 200);
});

test("small marks all over get more room than was set when they are more than Glint puts on a picture", async () => {
    const glint = await workshop({ files: { [PHOTO]: PICTURES[PHOTO] } });
    const page = await glint.run("Mark…", PHOTO);
    await page.fill("Where", "all over");
    await page.fill("Size", 5);
    await page.fill("Room between them", 0);
    const look = page.blocks[0].columns[0].find(({ picture }: { picture?: object }) => picture).picture;
    await page.press("Mark the picture");
    const marked = drawn(glint, "D:\\Photos\\Photo marked.jpg");
    assert.ok(stepsOf(look) <= 200 && putOn(marked).length > 100);
});

test("a strip that is only a pixel high gets as many marks all over as Glint puts on a picture", () => {
    const [picture, mark] = [
        { width: 250_000, height: 1 },
        { width: 1_000, height: 1 },
    ];
    const corners = cornersOn(picture, mark, { ...PLACING, where: "all over", distance: 0 });
    assert.equal(corners.length, 199);
});

test("words are on each picture as they were typed, whatever its size is", async () => {
    const words = "© Ada Lovelace Photography 2026";
    const paths = Array.from({ length: 50 }, (_, number) => `D:\\${number}.jpg`);
    const files = paths.map((path, number) => [path, { width: 600 + number * 7, height: 800 }]);
    const glint = await workshop({ files: Object.fromEntries(files) });
    const page = await glint.run("Mark…", ...paths);
    await page.fill("Words", words);
    for (const path of paths) {
        await page.fill("Picture", path);
        const svg = new TextDecoder().decode(page.pictures);
        assert.ok(svg.includes(`>${words}<`), svg);
    }
});

test("a mark has room for wide signs and for other scripts", () => {
    // As wide as Windows sets them in Segoe UI, for letters that are 1 high.
    const widths = {
        "© 2026": 3.32,
        "© OHO GMBH": 6.52,
        "№ 5": 1.94,
        "© Южный фонд": 7.47,
        "© ЮЖНЫЙ ФОНД": 8.45,
        "Ομήρου ώρα": 5.91,
        "© स्टूडियो सूरज": 6.24,
        "© شادي 2026": 5.93,
        "© 太阳摄影 2026": 7.59,
        ＡＢＣ: 3,
        "📷📷📷": 4.12,
    };
    const cut = Object.entries(widths).filter(([words, width]) => wordStamp(words).size.width < width * 100);
    assert.deepEqual(cut, []);
});

test("a chosen picture that is called a logo is the mark, and isn't marked itself", async () => {
    const glint = await workshop({ files: PICTURES });
    const page = await glint.run("Mark…", LOGO, PHOTO);
    assert.deepEqual([page.title, page.fields["Mark with"]], ["Mark the picture", LOGO]);
    await page.press("Mark the picture");
    const [[, ...place]] = putOn(drawn(glint, "D:\\Photos\\Photo marked.jpg"));
    assert.deepEqual(place, [1470, 845, 70]);
    assert.ok(!glint.paths.includes("D:\\Photos\\My logo marked.png"));
});

test("any of the chosen pictures can be the logo, and then the others are marked", async () => {
    const sign = "D:\\Photos\\Sign.png";
    const glint = await workshop({ files: { ...PICTURES, [sign]: { width: 100, height: 100 } } });
    const page = await glint.run("Mark…", LOGO, PHOTO, sign);
    await page.fill("Mark with", sign);
    await page.press("Mark 2 pictures");
    assert.deepEqual(
        glint.paths.filter((path) => path.includes("marked")),
        ["D:\\Photos\\My logo marked.png", "D:\\Photos\\Photo marked.jpg"],
    );
    const [[, ...place]] = putOn(drawn(glint, "D:\\Photos\\Photo marked.jpg"));
    assert.deepEqual(place, [1720, 720, 70]);
});

test("a logo that is still being read doesn't come after the person has chosen words", async () => {
    // In a test, what is written of a picture with such a name takes longest to come.
    const slow = `D:\\Photos\\${"logo ".repeat(1_000)}.png`;
    const glint = await workshop({ files: { [slow]: PICTURES[LOGO], [PHOTO]: PICTURES[PHOTO] } });
    const page = glint.begin("Mark…", slow, PHOTO);
    await untilThereIs("Mark with", page);
    await page.fill("Mark with", "Words");
    await page.done;
    assert.match(new TextDecoder().decode(page.pictures), /^<svg/);
});

test("without a logo it is words, and all that was set is there the next time", async () => {
    const glint = await workshop({ files: { [PHOTO]: PICTURES[PHOTO] } });
    const page = await glint.run("Mark…", PHOTO);
    await page.fill("Words", "Ada & Bob");
    await page.fill("Where", "top left");
    await page.press("Mark the picture");
    const [[, ...place]] = putOn(drawn(glint, "D:\\Photos\\Photo marked.jpg"));
    assert.deepEqual(place, [30, 30, 70]);

    const again = await glint.run("Mark…", PHOTO);
    assert.deepEqual([again.fields.Words, again.fields.Where], ["Ada & Bob", "top left"]);
    assert.match(new TextDecoder().decode(again.pictures), /Ada &#38; Bob/);
});

test("a logo can be in a folder that the person picks, and is found there the next time", async () => {
    const own = "D:\\Brand\\Sign.png";
    const files = { [PHOTO]: PICTURES[PHOTO], [own]: { width: 100, height: 100 }, "D:\\Brand\\Notes.txt": "" };
    const glint = await workshop({ files, picks: ["D:\\Brand"] });
    const page = await glint.run("Mark…", PHOTO);
    await page.press("Pick a folder with your logo…");
    assert.equal(page.fields["Mark with"], own);
    await page.press("Mark the picture");
    assert.equal((await glint.run("Mark…", PHOTO)).fields["Mark with"], own);
});

test("a picture that is chosen alone is marked, even if it is called a logo and is in the picked folder", async () => {
    const sign = "D:\\Photos\\Sign.png";
    const files = { [LOGO]: PICTURES[LOGO], [sign]: { width: 100, height: 100 } };
    const glint = await workshop({ files, picks: ["D:\\Photos"] });
    const page = await glint.run("Mark…", LOGO);
    await page.press("Pick a folder with your logo…");
    assert.deepEqual([page.title, page.fields["Mark with"]], ["Mark the picture", sign]);

    const again = await glint.run("Mark…", LOGO);
    assert.deepEqual([again.title, again.fields["Mark with"]], ["Mark the picture", ""]);
    await again.press("Mark the picture");
    assert.ok(glint.paths.includes("D:\\Photos\\My logo marked.png"));
});

test("a picture can't mark itself, and the page says so when there is no other in the folder", async () => {
    const glint = await workshop({ files: { [LOGO]: PICTURES[LOGO] }, picks: ["D:\\Photos"] });
    const page = await glint.run("Mark…", LOGO);
    await page.press("Pick a folder with your logo…");
    assert.deepEqual([page.title, page.fields["Mark with"]], ["Mark 0 pictures", LOGO]);
    await assert.rejects(page.press("Mark 0 pictures"), /can't be pressed now/);
    await page.fill("Mark with", "");
    assert.equal(page.title, "Mark the picture");
});

test("a folder with a logo is there though the person has picked one with a thousand photos before", async () => {
    const own = "D:\\Signs\\Sign.png";
    const many = Array.from({ length: 1_000 }, (_, number) => [`D:\\Photos\\${number}.jpg`, PICTURES[PHOTO]]);
    const files = { ...Object.fromEntries(many), [PHOTO]: PICTURES[PHOTO], [own]: { width: 100, height: 100 } };
    const glint = await workshop({ files, picks: ["D:\\Photos", "D:\\Signs"] });
    const page = await glint.run("Mark…", PHOTO);
    await page.press("Pick a folder with your logo…");
    await page.press("Pick a folder with your logo…");
    assert.equal(page.fields["Mark with"], own);
    await page.press("Mark the picture");
    assert.equal((await glint.run("Mark…", PHOTO)).fields["Mark with"], own);
});

test("a logo can be in a folder with a thousand pictures, though one that was picked before has as many", async () => {
    const many = (start: string) => Array.from({ length: 1_000 }, (_, number) => `${start}${number}.png`);
    const paths = [PHOTO, ...many("D:\\Cats\\"), ...many("D:\\Signs\\"), "D:\\Signs\\The logo.png"];
    const files = Object.fromEntries(paths.map((path) => [path, PICTURES[PHOTO]]));
    const glint = await workshop({ files, picks: ["D:\\Cats", "D:\\Signs"] });
    const page = await glint.run("Mark…", PHOTO);
    await page.press("Pick a folder with your logo…");
    await page.press("Pick a folder with your logo…");
    assert.equal(page.fields["Mark with"], "D:\\Signs\\The logo.png");

    await page.fill("Mark with", "D:\\Signs\\500.png");
    await page.press("Mark the picture");
    assert.equal((await glint.run("Mark…", PHOTO)).fields["Mark with"], "D:\\Signs\\500.png");
});

test("a chosen picture that is in the picked folder, too, is offered once", async () => {
    const glint = await workshop({ files: PICTURES, picks: ["D:\\Photos"] });
    const page = await glint.run("Mark…", PHOTO, LOGO);
    await page.press("Pick a folder with your logo…");
    const [marks] = page.blocks[0].columns[1].find(({ form }: { form?: object }) => form).form;
    assert.deepEqual(
        marks.of.map(({ value }: { value: string }) => value),
        ["", LOGO, PHOTO],
    );
});

test("a picked folder without a picture is told to be none for a logo", async () => {
    const files = { [PHOTO]: PICTURES[PHOTO], "D:\\Texts\\Notes.txt": "" };
    const glint = await workshop({ files, picks: ["D:\\Texts"] });
    const page = await glint.run("Mark…", PHOTO);
    await assert.rejects(page.press("Pick a folder with your logo…"), /There are no pictures in “Texts”/);
});

test("it says that of a picture that moves only the first is marked", async () => {
    const files = { "D:\\Cat.gif": { width: 500, height: 400, pages: 30 } };
    const page = await (await workshop({ files })).run("Mark…", "D:\\Cat.gif");
    assert.match(page.texts.join(), /Only the first of its 30 pictures/);
});

test("without words and without a logo there is nothing to mark with", async () => {
    const glint = await workshop({ files: { [PHOTO]: PICTURES[PHOTO] } });
    const page = await glint.run("Mark…", PHOTO);
    await page.fill("Words", " ");
    await assert.rejects(page.press("Mark the picture"), /can't be pressed now/);
});
