// "Arrange pages…": joins files, and sorts, turns, takes out and saves pages.

import assert from "node:assert/strict";
import { test } from "node:test";
import { dictOfPage } from "../pdf/pages.ts";
import { dictIn, isText, listIn, numbersIn } from "../pdf/values.ts";
import { assertSound, book, desk, reading, stream, textIn, textsOn } from "./making.ts";
import { WITH_PASSWORD } from "./others.ts";

const [A, B] = ["D:\\Letters\\A.pdf", "D:\\Letters\\B.pdf"];

/** How far each page is turned. */
const turnsIn = (bytes: Uint8Array) =>
    reading(bytes, ({ pages }) => Promise.all(pages.map(async (page) => (await dictOfPage(page)).get("Rotate"))));

test("the pages of several files can be sorted, turned and taken out, and are saved as one file", async () => {
    const glint = await desk({ files: { [A]: book(3), [B]: book(2, { page: () => "/Rotate 90" }) } });
    const page = await glint.run("Arrange pages…", A, B);
    assert.deepEqual(page.tiles, [
        { title: "Page 1", detail: "A" },
        { title: "Page 2", detail: "A" },
        { title: "Page 3", detail: "A" },
        { title: "Page 1", detail: "B" },
        { title: "Page 2", detail: "B" },
    ]);
    await page.order(4, 0, 1, 2, 3);
    await page.tick(0, 2);
    await page.press("Turn right");
    await page.untick(0, 2);
    await page.tick(1);
    await page.press("Take out");
    await page.press("Save");

    const saved = glint.bytes("D:\\Letters\\A and B.pdf");
    await assertSound(saved);
    assert.deepEqual(await textsOn(saved), ["Page 2", "Page 2", "Page 3", "Page 1"]);
    assert.deepEqual(await turnsIn(saved), [180, 90, 0, 90]);
    assert.ok(!page.isOpen);
});

test("a right click means that page alone, or all that are ticked when it is one of them", async () => {
    const glint = await desk({ files: { [A]: book(4) } });
    const page = await glint.run("Arrange pages…", A);
    const titles = () => page.tiles.map(({ title }) => title);
    await page.tick(0, 1);
    assert.deepEqual(page.menu(2), ["Turn left", "Turn right", "Take out"]);
    await page.choose("Turn right", 2);
    await page.choose("Turn left", 1);
    assert.deepEqual(Object.values(page.ticked), [[0, 1]]);
    await page.choose("Take out", 3);
    assert.deepEqual(titles(), ["Page 1", "Page 2", "Page 3"]);
    assert.deepEqual(Object.values(page.ticked), [[0, 1]]);
    await page.press("Take back");
    await page.press("Save");
    assert.deepEqual(await turnsIn(glint.bytes("D:\\Letters\\A (arranged).pdf")), [270, 270, 90, 0]);
    const again = await glint.run("Arrange pages…", A);
    await again.tick(0, 1);
    await again.choose("Take out", 0);
    assert.deepEqual(
        again.tiles.map(({ title }) => title),
        ["Page 3", "Page 4"],
    );
});

test("each change can be taken back", async () => {
    const glint = await desk({ files: { [A]: book(3) } });
    const page = await glint.run("Arrange pages…", A);
    await page.tick(1);
    await page.press("Turn left");
    await page.order(2, 1, 0);
    await page.untick(1);
    await page.tick(0, 2);
    await page.press("Take out");
    assert.equal(page.tiles.length, 1);
    await page.press("Take back");
    assert.deepEqual(
        page.tiles.map(({ title }) => title),
        ["Page 3", "Page 2", "Page 1"],
    );
    await page.press("Take back");
    await page.press("Take back");
    await page.press("Save");
    const saved = glint.bytes("D:\\Letters\\A (arranged).pdf");
    assert.deepEqual(
        [await textsOn(saved), await turnsIn(saved)],
        [
            ["Page 1", "Page 2", "Page 3"],
            [0, 0, 0],
        ],
    );
});

test("only the ticked pages are saved as they stand, and the name says which these are", async () => {
    const glint = await desk({ files: { [A]: book(12) } });
    const page = await glint.run("Arrange pages…", A);
    await page.tick(7, 1, 2);
    await page.press("Save only the ticked pages");
    assert.deepEqual(await textsOn(glint.bytes("D:\\Letters\\A (pages 2-3, 8).pdf")), ["Page 2", "Page 3", "Page 8"]);
    assert.ok(page.isOpen);
    await page.fill("Name of the new file", "The end.pdf");
    await page.press("Save only the ticked pages");
    assert.equal((await textsOn(glint.bytes("D:\\Letters\\The end.pdf"))).length, 3);
    await page.fill("Name of the new file", "a/b");
    await assert.rejects(page.press("Save only the ticked pages"), /The name of a file can't have a \/ in it/);
});

test("a page is shown large, as it is turned", async () => {
    const glint = await desk({ files: { [A]: book(2) } });
    const page = await glint.run("Arrange pages…", A);
    await page.tick(1);
    await page.press("Turn left");
    await page.open(1);
    assert.equal(page.title, "Page 2 of “A.pdf”");
    const { picture } = page.blocks.find((block) => block.picture);
    assert.deepEqual([picture.page, picture.steps.at(-1)], [2, { turn: 270 }]);
    await page.press("Back");
    assert.equal(page.tiles.length, 2);
});

test("a file that can't be read is left out, and it says why", async () => {
    const glint = await desk({ files: { [A]: WITH_PASSWORD, [B]: book(1) } });
    const page = await glint.run("Arrange pages…", A, B);
    assert.equal(page.tiles.length, 1);
    assert.ok(page.texts.includes("“A.pdf” is locked with a password. Unlock it first"));
    await assert.rejects(glint.run("Arrange pages…", A), /“A.pdf” is locked with a password. Unlock it first/);
});

test("nothing is left of a file whose writing is stopped", async () => {
    const noise = textIn(crypto.getRandomValues(new Uint8Array(60_000))).repeat(50);
    const picture = `<</Type/XObject/Subtype/Image/Length ${noise.length}>>\nstream\n${noise}\nendstream`;
    const files = { [A]: book(1, { page: () => "/Resources<</XObject<</P 9 0 R>>>>", objects: { 9: picture } }) };
    const glint = await desk({ files });
    const page = await glint.run("Arrange pages…", A);
    page.stop(({ text }) => text === "Writing “A (arranged).pdf”");
    await page.press("Save");
    assert.deepEqual([glint.paths, glint.log], [[A], []]);
});

test("a file that has changed since its pages were read isn't taken for the old one", async () => {
    const glint = await desk({ files: { [A]: book(2) } });
    const page = await glint.run("Arrange pages…", A);
    const other = await glint.run("Title and author…", A);
    await other.fill("Title", "Another one now");
    await other.press("Change the file");
    await assert.rejects(page.press("Save"), /“A.pdf” has changed meanwhile. Open it here once more/);
    assert.deepEqual(glint.paths, [A]);
});

test("a long document keeps the order of its pages", async () => {
    const glint = await desk({ files: { [A]: book(300) } });
    const page = await glint.run("Arrange pages…", A);
    await page.order(...Array.from({ length: 300 }, (_, at) => 299 - at));
    await page.press("Save");
    const saved = glint.bytes("D:\\Letters\\A (arranged).pdf");
    await assertSound(saved);
    assert.deepEqual(
        await textsOn(saved),
        Array.from({ length: 300 }, (_, at) => `Page ${300 - at}`),
    );
});

test("a page keeps what a part of it needs that has nothing of its own, as in old files", async () => {
    // The page itself uses only the part, and that writes with the font of the page. Of the other one nobody needs more.
    const file = (more: string) =>
        book(2, {
            page: () => "/Resources 5 0 R",
            objects: {
                4: "<</Type/Font/Subtype/Type1/BaseFont/Courier>>",
                5: "<</Font<</F 3 0 R/G 4 0 R>>/XObject<</Part 6 0 R>>>>",
                6: stream("BT /F 9 Tf (Part) Tj ET", `/Type/XObject/Subtype/Form/BBox[0 0 9 9]${more}`),
                101: stream("/Part Do"),
            },
        });
    assert.deepEqual(await keptAlone(file(""), "Font"), ["F", "G"]);
    assert.deepEqual(await keptAlone(file("/Resources<</Font<</F 3 0 R>>>>"), "Font"), []);
});

/** The names that are left of this kind of resources when the first page of a file is saved alone. */
async function keptAlone(bytes: Uint8Array, kind: string): Promise<string[]> {
    const glint = await desk({ files: { [A]: bytes } });
    const page = await glint.run("Arrange pages…", A);
    await page.tick(0);
    await page.press("Save only the ticked pages");
    return reading(glint.bytes("D:\\Letters\\A (page 1).pdf"), async ({ pages }) => {
        const things = await dictIn(await dictIn(await dictOfPage(pages[0]), "Resources"), kind);
        return [...(things?.keys() ?? [])];
    });
}

test("a page that is saved alone takes no pictures of other pages along, wherever the list of them stands", async () => {
    for (const resources of ["5 0 R", "<</XObject 6 0 R>>"]) {
        const file = book(2, {
            page: () => `/Resources ${resources}`,
            objects: {
                5: "<</XObject 6 0 R>>",
                6: "<</One 7 0 R/Two 8 0 R>>",
                7: stream("0 0 9 9 re f", "/Type/XObject/Subtype/Form/BBox[0 0 9 9]/Resources<<>>"),
                8: stream("0 0 5 5 re f", "/Type/XObject/Subtype/Form/BBox[0 0 9 9]/Resources<<>>"),
                101: stream("/One Do"),
                102: stream("/Two Do"),
            },
        });
        assert.deepEqual(await keptAlone(file, "XObject"), ["One"], resources);
    }
});

test("a page keeps what its plain colors are exactly, which no page calls by its name", async () => {
    const file = book(2, {
        page: () => "/Resources 5 0 R",
        objects: {
            4: "[/CalRGB<</WhitePoint[0.95 1 1.09]/Gamma[2.2 2.2 2.2]>>]",
            5: "<</Font<</F 3 0 R>>/ColorSpace<</DefaultRGB 4 0 R/Used 4 0 R/Other 4 0 R>>>>",
            101: stream("/Used cs 1 0 0 sc 0 0 9 9 re f 1 0 0 rg 9 0 9 9 re f"),
        },
    });
    assert.deepEqual(await keptAlone(file, "ColorSpace"), ["DefaultRGB", "Used"]);
});

test("very large and very small numbers are written with all of their digits", async () => {
    // The first is the largest one that many programs know. They write it for a box without an end.
    const box = [-340282346638528859811704183484516925440, 0.00000012, 1e21, 5.25];
    const file = book(2, {
        page: () => "/ArtBox[-340282346638528859811704183484516925440 .00000012 1000000000000000000000 5.25]",
    });
    const glint = await desk({ files: { [A]: file } });
    const page = await glint.run("Arrange pages…", A);
    await page.press("Save");
    const boxes = await reading(glint.bytes("D:\\Letters\\A (arranged).pdf"), ({ pages }) =>
        Promise.all(pages.map(async (page) => numbersIn(await dictOfPage(page), "ArtBox"))),
    );
    assert.deepEqual(boxes, [box, box]);
});

test("a new file says which one it comes from, and that it is another", async () => {
    const files = { [A]: book(2, { trailer: "/ID[(the first)(the second)]" }), [B]: book(1) };
    const glint = await desk({ files });
    const idsOf = async (...paths: string[]) => {
        const page = await glint.run("Arrange pages…", ...paths);
        await page.fill("Name of the new file", "New");
        await page.press("Save");
        const { trailer } = await reading(glint.bytes(glint.paths.at(-1) ?? ""), async (pdf) => pdf);
        return (await listIn(trailer, "ID")).filter(isText);
    };
    const [first, second] = await idsOf(A);
    assert.equal(textIn(first), "the first");
    assert.equal(second.length, 16);
    const [joined] = await idsOf(A, B);
    assert.equal(joined.length, 16);
});

test("the new file has only what its pages need, and has it once", async () => {
    const shared = `% shared ${"x".repeat(50)}`;
    const files = {
        [A]: book(3, {
            page: () => "/Resources<</Font<</F 3 0 R>>/XObject<</Used 7 0 R>>>>",
            objects: {
                7: `<</Type/XObject/Subtype/Form/BBox[0 0 9 9]/Length ${shared.length}>>\nstream\n${shared}\nendstream`,
                8: "(nothing leads to this)",
            },
        }),
    };
    const glint = await desk({ files });
    const page = await glint.run("Arrange pages…", A);
    await page.press("Save");
    const saved = textIn(glint.bytes("D:\\Letters\\A (arranged).pdf"));
    assert.equal(saved.split(shared).length, 2);
    assert.ok(!saved.includes("nothing leads to this"));
});
