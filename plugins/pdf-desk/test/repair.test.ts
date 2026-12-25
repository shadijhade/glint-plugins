// What a file without its end still has when the objects that lead to its pages are packed into others.

import assert from "node:assert/strict";
import { test } from "node:test";
import { bookmarksOf } from "../pdf/outline.ts";
import { bytesOf, objectsOfBook, pdfOf, reading, stream, textIn, textsOn } from "./making.ts";

/** A catalog, a tree with these pages of a book, and a bookmark with this title: three objects from `at` on. */
const lead = (at: number, title: string, ...pages: number[]): Record<number, string> => ({
    [at]: `<</Type/Catalog/Pages ${at + 1} 0 R/Outlines<</First ${at + 2} 0 R>>>>`,
    [at + 1]: `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((page) => `${page + 10} 0 R`).join(" ")}]>>`,
    [at + 2]: `<</Title(${title})/Dest[${pages[0] + 10} 0 R/Fit]>>`,
});

/** An object with others in it. */
function pack(objects: Record<number, string>): string {
    let [heads, text] = ["", ""];
    for (const [number, object] of Object.entries(objects)) {
        heads += `${number} ${text.length} `;
        text += `${object} `;
    }
    return stream(heads + text, `/Type/ObjStm/N ${Object.keys(objects).length}/First ${heads.length}`);
}

/** The objects of a book with three pages, but for the first two, which lead to them. */
const PAGES = Object.fromEntries(Object.entries(objectsOfBook(3)).slice(2));

/** A file with these objects, and nothing behind them. */
const withoutEnd = (objects: Record<number, string>): string => textIn(pdfOf(objects)).replace(/xref\n0[^]*/, "");

/** What stands on the pages of a file, and the titles of its bookmarks. */
async function foundIn(file: string): Promise<{ pages: string[]; bookmarks: string[] }> {
    const bookmarks = await reading(bytesOf(file), async (pdf) => (await bookmarksOf(pdf)).map(({ title }) => title));
    return { pages: await textsOn(bytesOf(file)), bookmarks };
}

test("a file without its end keeps its bookmarks and the order of its pages, though both are packed", async () => {
    const newest = { pages: ["Page 3", "Page 1", "Page 2"], bookmarks: ["New"] };
    const packed = { ...PAGES, 300: pack(lead(1, "New", 3, 1, 2)) };
    assert.deepEqual(await foundIn(withoutEnd(packed)), newest);
    // What stands further behind is newer, packed or not.
    assert.deepEqual(await foundIn(withoutEnd({ ...packed, ...lead(40, "Old", 1, 2, 3) })), newest);
    const both = withoutEnd({ ...PAGES, 300: pack(lead(1, "Old", 1, 2, 3)), ...lead(400, "New", 3, 1, 2) });
    assert.deepEqual(await foundIn(both), newest);
    // Where the file still says which one counts, that does.
    assert.deepEqual(await foundIn(`${both}trailer\n<</Root 1 0 R>>\n`), {
        pages: ["Page 1", "Page 2", "Page 3"],
        bookmarks: ["Old"],
    });
});

test("where the last version was cut off, the one before it counts", async () => {
    const file = withoutEnd({ ...PAGES, 300: pack(lead(1, "Old", 2, 3)), 301: pack(lead(1, "New", 3, 1, 2)) });
    const old = { pages: ["Page 2", "Page 3"], bookmarks: ["Old"] };
    assert.deepEqual(await foundIn(file.slice(0, file.lastIndexOf("<</Type/Catalog"))), old);
});

test("pages whose branch was cut off come behind the others, but none that was taken out of the document", async () => {
    // Two branches hang on the tree. The first has page 3, and had page 4 before. Pages 1 and 2 are on the other one.
    const book = objectsOfBook(4, { page: (number) => `/Parent ${number > 2 ? 5 : 400} 0 R` });
    const tree = { 2: "<</Type/Pages/Count 3/Kids[5 0 R 400 0 R]>>", 5: "<</Type/Pages/Count 1/Kids[13 0 R]>>" };
    const file = withoutEnd({ ...book, ...tree });
    assert.deepEqual((await foundIn(file)).pages, ["Page 3", "Page 1", "Page 2"]);
    const half = `${file}400 0 obj\n<</Type/Pages/Parent 2 0 R/Count 2/Kids[12 0 R`;
    assert.deepEqual((await foundIn(half)).pages, ["Page 3", "Page 2", "Page 1"]);
});

test("pages that were taken out stay out, though their old branch has others in it or is that of another file", async () => {
    // Page 5 was in a branch that has page 2 and a branch with two others now. Pages 6 and 7 are still on the tree of a
    // file whose pages were joined with these. The branch 500 is missing, so what hangs on nothing is looked for.
    const parents = [2, 5, 6, 6, 5, 60, 60];
    const book = objectsOfBook(7, { page: (number) => `/Parent ${parents[number - 1]} 0 R` });
    const tree = {
        2: "<</Type/Pages/Count 5/Kids[11 0 R 5 0 R 500 0 R]>>",
        5: "<</Type/Pages/Parent 2 0 R/Count 3/Kids[12 0 R 6 0 R]>>",
        6: "<</Type/Pages/Parent 5 0 R/Count 2/Kids[13 0 R 14 0 R]>>",
        60: "<</Type/Pages/Count 2/Kids[16 0 R 17 0 R]>>",
    };
    const file = withoutEnd({ ...book, ...tree });
    assert.deepEqual((await foundIn(file)).pages, ["Page 1", "Page 2", "Page 3", "Page 4"]);
});
