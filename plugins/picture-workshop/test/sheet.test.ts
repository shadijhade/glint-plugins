// "Contact sheet…": where the pictures and their names go, and what becomes of one that can't be read.

import assert from "node:assert/strict";
import { test } from "node:test";
import { layOut, placeIn, type SheetSettings } from "../making/layout.ts";
import { lettering, shortened, widthOf } from "../making/lettering.ts";
import { inkOn } from "../making/plain.ts";
import { drawn, putOn, stepsOf, workshop, type Drawn } from "./workshop.ts";

const SETTINGS: SheetSettings = {
    paper: "a4",
    columns: 2,
    rows: 3,
    space: 2,
    ground: "#ffffff",
    hasNames: true,
    heading: "Summer",
    format: "jpg",
};

/** The path of a photo with this number, and so many of them, each twice as wide as high. */
const photo = (number: number) => `D:\\Photos\\${number}.jpg`;
const photos = (count: number) =>
    Object.fromEntries(Array.from({ length: count }, (_, number) => [photo(number), { width: 400, height: 200 }]));

/** How many pictures were put on a sheet in the size of their place. The names are one more, to which nothing was done. */
const countOn = (sheet: Drawn) => putOn(sheet).filter(([{ steps }]) => steps).length;

test("no two pictures are on the same place, and none leaves the sheet", () => {
    const size = { width: 1000, height: 1400 };
    const { areas, letters } = layOut(SETTINGS, size, false);
    assert.equal(areas.length, 6);
    for (const [number, { x, y, width, height }] of areas.entries()) {
        assert.ok(x > 0 && y > 0 && x + width < size.width && y + height + letters < size.height);
        const below = areas[number + SETTINGS.columns];
        assert.ok(!below || below.y > y + height + letters);
        assert.ok(number % 2 === 0 || x > areas[number - 1].x + areas[number - 1].width);
    }
});

test("who reads from the right finds the first picture there", () => {
    const [fromLeft, fromRight] = [false, true].map(
        (isRightToLeft) => layOut(SETTINGS, { width: 1000, height: 1400 }, isRightToLeft).areas,
    );
    assert.deepEqual(fromRight.slice(0, 2), [fromLeft[1], fromLeft[0]]);
});

test("a picture is in the middle of its place, as large as that lets it be", () => {
    const area = { x: 10, y: 20, width: 100, height: 100 };
    assert.deepEqual(placeIn(area, { width: 400, height: 200 }), { x: 10, y: 45, width: 100, height: 50 });
    assert.deepEqual(placeIn(area, { width: 20, height: 40 }), { x: 35, y: 20, width: 50, height: 100 });
});

test("the names are dark on a light sheet, and light on a dark one", () => {
    const [dark, light] = ["#202020", "#f0f0f0"];
    assert.deepEqual(["#ffffff", "#ffff00", "#00ff00"].map(inkOn), [dark, dark, dark]);
    assert.deepEqual(["#000000", "#0000ff", "#ff0000"].map(inkOn), [light, light, light]);
});

test("each name is below its picture, and the heading above them all", async () => {
    const files = photos(4);
    const glint = await workshop({ files });
    const page = await glint.run("Contact sheet…", ...Object.keys(files));
    await page.fill("Columns", 2);
    await page.fill("Heading", "Summer");
    const svg = new TextDecoder().decode(page.pictures);
    const lines = Array.from(svg.matchAll(/<text x="(.*?)" y="(.*?)".*?>(.*?)</g), ([, x, y, text]) => ({
        text,
        middle: Number(x),
        foot: Number(y),
    }));
    assert.deepEqual(
        lines.map(({ text }) => text),
        ["Summer", "0.jpg", "1.jpg", "2.jpg", "3.jpg"],
    );
    const [heading, ...names] = lines;
    const pictures = putOn(page.blocks[0].columns[0][0].picture).slice(0, names.length);
    for (const [number, [{ steps = [] }, x, y]] of pictures.entries()) {
        const [width = 0, height = 0] = steps[0].resize ?? [];
        const { middle, foot } = names[number];
        assert.ok(middle === x + width / 2 && foot > y + height && heading.foot < y);
    }

    await page.fill("Heading", "");
    await page.fill("Names below the pictures", false);
    assert.ok(!new TextDecoder().decode(page.pictures).includes("<svg"));
});

test("as many sheets are made as the pictures need", async () => {
    const files = photos(7);
    const glint = await workshop({ files });
    const page = await glint.run("Contact sheet…", ...Object.keys(files));
    await page.fill("Columns", 3);
    await page.fill("Rows", 1);
    assert.deepEqual(page.facts, { Pictures: 7, Sheets: 3 });
    await page.press("Make 3 sheets");
    const sheets = [1, 2, 3].map((number) => drawn(glint, `D:\\Photos\\Contact sheet ${number}.jpg`));
    assert.deepEqual(sheets.map(countOn), [3, 3, 1]);
    assert.deepEqual([page.isOpen, page.notices], [false, ["3 sheets are made"]]);
});

test("there are never more pictures on a sheet than Glint puts on one", async () => {
    const files = photos(150);
    const glint = await workshop({ files });
    const page = await glint.run("Contact sheet…", ...Object.keys(files));
    await page.fill("Rows", 12);
    await page.fill("Columns", 12);
    assert.deepEqual([page.fields.Rows, page.fields.Columns], [12, 8]);
    const look = page.blocks[0].columns[0][0].picture;
    await page.press("Make 2 sheets");
    const made = drawn(glint, "D:\\Photos\\Contact sheet 1.jpg");
    assert.deepEqual([look, made].map(countOn), [96, 96]);
    assert.ok(stepsOf(look) <= 200 && stepsOf(made) <= 200);
});

test("the sheet has a line around it on the page, as a white one has no edge there, and none in the file", async () => {
    const files = photos(120);
    const glint = await workshop({ files });
    const page = await glint.run("Contact sheet…", ...Object.keys(files));
    const look = (): Drawn => page.blocks[0].columns[0][0].picture;
    assert.deepEqual(look().steps?.at(-1), { on: [854, 1206, "#b4b4b4"] });
    await page.fill("Rows", 9);
    await page.fill("Columns", 12);
    assert.ok(stepsOf(look()) <= 200);
    await page.press("Make 2 sheets");
    const made = drawn(glint, "D:\\Photos\\Contact sheet 1.jpg");
    assert.ok(!made.steps?.some(({ on }) => on));
});

test("a picture that can't be read leaves no gap, and is named", async () => {
    const files = { ...photos(5), [photo(1)]: "no picture" };
    const glint = await workshop({ files });
    const page = await glint.run("Contact sheet…", ...Object.keys(files));
    await page.fill("Columns", 2);
    await page.fill("Rows", 2);
    assert.deepEqual(
        page.rows.map(([name]) => name),
        ["1.jpg"],
    );
    await page.press("Make the sheet");
    assert.equal(countOn(drawn(glint, "D:\\Photos\\Contact sheet.jpg")), 4);
});

test("a broken picture that nobody saw on the first sheet is named once the sheets are made", async () => {
    const files = { ...photos(30), [photo(25)]: "no picture" };
    const glint = await workshop({ files });
    const page = await glint.run("Contact sheet…", ...Object.keys(files));
    await page.press("Make 2 sheets");
    assert.equal(countOn(drawn(glint, "D:\\Photos\\Contact sheet 2.jpg")), 9);
    assert.deepEqual([page.isOpen, page.rows[0][0]], [true, "25.jpg"]);
});

test("a name can have any sign in it, and is never wider than its place", () => {
    const line = { text: 'A & B <"C">\u0007', x: 50, y: 20, letters: 10, width: 500 };
    const lines = [line, { ...line, text: "A name that is too long", width: 60 }];
    const svg = new TextDecoder().decode(lettering({ width: 100, height: 30 }, lines, "#000000"));
    assert.match(svg, />A &#38; B &#60;&#34;C&#34;&#62; <\/text>/);
    assert.match(svg, />A na.*…long<\/text>/);
});

test("a name that is too long loses its middle, and never half a sign", () => {
    assert.equal(shortened("IMG_0001.jpg", 100), "IMG_0001.jpg");
    const short = shortened("A very long name of a photo from the summer 0231.jpg", 10);
    assert.ok(widthOf(short) <= 10);
    assert.match(short, /^A very.*….*0231\.jpg$/);
    const family = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}";
    assert.equal(shortened(family.repeat(9), 8).replaceAll(family, ""), "…");
});
