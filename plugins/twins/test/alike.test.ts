// Tests "Find pictures that look alike…". In a test all pictures are grey, so all of them look alike.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "glint/test";
import { read, written, type Look } from "../finding/looks.ts";
import { startTwins } from "./twins.ts";

const FIND = "Find pictures that look alike…";

/** A picture with these pixels, whose file has so many bytes. */
function picture(width: number, height: number, bytes: number) {
    return { width, height, data: "x".repeat(bytes) };
}

const photos = {
    "D:\\Photos\\2025\\Lake, bad.jpg": picture(4_000, 3_000, 200),
    "D:\\Photos\\2025\\Lake.txt": "It was cold.",
    "D:\\Photos\\2025\\Lake.webp": picture(1_600, 1_200, 90),
    "D:\\Photos\\Lake, small.jpg": picture(800, 600, 90),
    "D:\\Photos\\Lake.jpg": picture(4_000, 3_000, 700),
};

/** What is kept in the store of pictures that were looked at, once each has got another look by its width. */
function repainted(stored: ReadonlyMap<string, unknown>, paint: (look: Look, width: number) => unknown) {
    const sheet: Record<string, [width: number, height: number, look: string]> = JSON.parse(
        JSON.stringify(stored.get("sheet 0")),
    );
    for (const known of Object.values(sheet)) {
        const look = read(known[2]);
        paint(look, known[0]);
        known[2] = written(look);
    }
    return { "sheet 0": sheet };
}

test("of the same photo in several sizes and qualities, the one with the most pixels and bytes stays", async () => {
    const glint = await startTwins({ files: photos });
    const page = await glint.run(FIND, "D:\\Photos");
    assert.equal(page.title, "Pictures that look alike in “Photos”");
    assert.deepEqual(page.tiles, [
        // A tile has room for about 28 letters.
        { title: "Lake.jpg", detail: "Best, 4000 × 3000" },
        { title: "Lake, bad.jpg", detail: "100% alike, 4000 × 3000" },
        { title: "Lake.webp", detail: "100% alike, 1600 × 1200" },
        { title: "Lake, small.jpg", detail: "100% alike, 800 × 600" },
    ]);
    assert.deepEqual(Object.values(page.ticked), [[1, 2, 3]]);
    await page.press("Recycle 3 files and free 380 B");
    assert.deepEqual(glint.paths, ["D:\\Photos\\2025\\Lake.txt", "D:\\Photos\\Lake.jpg"]);
    assert.ok(page.texts.includes("No two pictures look alike"));
});

test("two pictures can be seen one over the other, and it can be decided there which of them goes", async () => {
    const glint = await startTwins({ files: photos });
    const page = await glint.run(FIND, "D:\\Photos");
    await page.open(2);
    assert.equal(page.title, "“Lake.jpg” and “Lake.webp”");
    assert.deepEqual(page.fields, {
        "D:\\Photos\\Lake.jpg": false,
        "D:\\Photos\\2025\\Lake.webp": true,
    });
    await page.fill("D:\\Photos\\2025\\Lake.webp", false);
    await page.press("Back");
    assert.deepEqual(Object.values(page.ticked), [[1, 3]]);
    assert.ok(page.buttons.includes("Recycle 2 files and free 290 B"));
});

test("another picture than the best one can be kept, with a right click on it", async () => {
    const glint = await startTwins({ files: photos });
    const page = await glint.run(FIND, "D:\\Photos");
    await page.choose("Keep only this one", 2);
    assert.deepEqual(Object.values(page.ticked), [[0, 1, 3]]);
    await page.press("Recycle 3 files and free 990 B");
    assert.deepEqual(glint.paths, ["D:\\Photos\\2025\\Lake.txt", "D:\\Photos\\2025\\Lake.webp"]);
});

test("a picture that can't be read or is only online is named, and the others are compared", async () => {
    const online = { ...picture(4_000, 3_000, 800), isOnline: true };
    const files = { ...photos, "D:\\Photos\\Broken.jpg": "no picture", "D:\\Photos\\Boat.jpg": online };
    const glint = await startTwins({ files });
    const page = await glint.run(FIND, "D:\\Photos");
    assert.deepEqual(page.texts.slice(0, 2), [
        "“Boat.jpg” is only online. Keep it on this PC to have it compared",
        "“Broken.jpg” can't be read",
    ]);
    assert.deepEqual([page.facts.Pictures, page.tiles.length], [4, 4]);
});

test("a folder that can't be read is named, and nobody says then that no two pictures look alike", async () => {
    const files = {
        "D:\\Photos\\Lake.jpg": picture(4_000, 3_000, 700),
        "D:\\Photos\\Secret": { data: null, fails: "Access is denied" },
        "D:\\Photos\\Secret\\Lake.jpg": picture(800, 600, 90),
    };
    const page = await (await startTwins({ files })).run(FIND, "D:\\Photos");
    assert.deepEqual(page.texts, ["“Secret” can't be read"]);
});

test("a picture that can be reached in two ways is there once, as nothing would be left of it", async () => {
    // Such as over a drive that stands for a folder.
    const files = {
        "D:\\Photos\\Boat.jpg": picture(4_000, 3_000, 700),
        "D:\\Photos\\Boat, small.jpg": picture(800, 600, 90),
        "X:\\Boat.jpg": { width: 4_000, height: 3_000, sameAs: "D:\\Photos\\Boat.jpg" },
    };
    const glint = await startTwins({ files });
    const page = await glint.run(FIND, "D:\\Photos", "X:");
    assert.deepEqual(
        page.tiles.map(({ title }) => title),
        ["Boat.jpg", "Boat, small.jpg"],
    );
    assert.ok(page.buttons.includes("Recycle 1 file and free 90 B"));
});

test("pictures that move or have several pages aren't compared, as one sees only how they begin", async () => {
    const files = {
        "D:\\Films\\First.gif": { ...picture(800, 600, 400), pages: 90 },
        "D:\\Films\\Second.gif": { ...picture(800, 600, 300), pages: 40 },
        "D:\\Films\\Letter to Ann.tif": { ...picture(800, 600, 200), pages: 3 },
        "D:\\Films\\Still.gif": picture(800, 600, 90),
        "D:\\Films\\Still.png": picture(800, 600, 80),
    };
    const glint = await startTwins({ files });
    const page = await glint.run(FIND, "D:\\Films");
    assert.deepEqual(
        page.tiles.map(({ title }) => title),
        ["Still.gif", "Still.png"],
    );
});

test("a photo is compared though there is more in its file, as phones put it there for depth and light", async () => {
    const files = {
        "D:\\Phone\\Lake.heic": { ...picture(800, 600, 400), pages: 3 },
        "D:\\Phone\\Lake.jpg": picture(800, 600, 80),
    };
    const page = await (await startTwins({ files })).run(FIND, "D:\\Phone");
    assert.equal(page.tiles.length, 2);
});

test("what a picture looks like is known the next time, unless its file has changed since", async () => {
    const first = await startTwins({ files: photos });
    await first.run(FIND, "D:\\Photos");
    // Nobody could tell now what these look like, but for one that is another file.
    const files = {
        "D:\\Photos\\Lake.jpg": "x".repeat(700),
        "D:\\Photos\\Lake, small.jpg": "x".repeat(90),
        "D:\\Photos\\2025\\Lake.webp": "x".repeat(91),
    };
    const second = await startTwins({ files, stored: Object.fromEntries(first.stored) });
    const page = await second.run(FIND, "D:\\Photos");
    assert.deepEqual(
        page.tiles.map(({ title }) => title),
        ["Lake.jpg", "Lake, small.jpg"],
    );
    assert.ok(page.texts.includes("“Lake.webp” can't be read"));
});

test("folders can be left out, now and the next time", async () => {
    const glint = await startTwins({ files: photos });
    const page = await glint.run(FIND, "D:\\Photos");
    await page.fill("Folders to skip", "2025");
    assert.equal(page.tiles.length, 4);
    await page.press("Look again");
    const names = ({ tiles }: Page) => tiles.map(({ title }) => title);
    assert.deepEqual(names(page), ["Lake.jpg", "Lake, small.jpg"]);
    assert.ok(!page.buttons.includes("Look again"));
    assert.deepEqual(names(await glint.run(FIND, "D:\\Photos")), ["Lake.jpg", "Lake, small.jpg"]);
});

test("once there is no room for more, what was looked at long ago is forgotten", async () => {
    const old = (count: number) =>
        Object.fromEntries(Array.from({ length: count }, (_, number) => [`${number} 1 1`, [4, 3, "AAAA"]]));
    // The last of the 40 sheets is nearly full, and the first one is the oldest.
    const stored = { sheet: 39, "sheet 39": old(497), "sheet 0": old(500), "sheet 1": old(500) };
    const first = await startTwins({ files: photos, stored });
    await first.run(FIND, "D:\\Photos");
    const files = { "D:\\New\\Boat.jpg": picture(800, 600, 50) };
    const second = await startTwins({ files, stored: Object.fromEntries(first.stored) });
    await second.run(FIND, "D:\\New");
    const kept = [39, 0, 1].map((number) => Object.keys(Object(second.stored.get(`sheet ${number}`))).length);
    assert.deepEqual(kept, [501, 1, 500]);
});

test("a photo that looks different isn't in the group, and how alike they have to be can be set", async () => {
    const first = await startTwins({ files: photos });
    await first.run(FIND, "D:\\Photos");
    // The WebP becomes another photo: it is black in a corner.
    const stored = repainted(first.stored, ({ colors }, width) => width === 1_600 && colors.fill(0, 0, 2));
    const second = await startTwins({ files: photos, stored });
    const page = await second.run(FIND, "D:\\Photos");
    assert.deepEqual(
        page.tiles.map(({ title }) => title),
        ["Lake.jpg", "Lake, bad.jpg", "Lake, small.jpg"],
    );
    await page.fill("How alike", 85);
    assert.equal(page.tiles.length, 4);
    const next = await second.run(FIND, "D:\\Photos");
    assert.deepEqual([next.fields["How alike"], next.tiles.length], [85, 4]);

    // A picture that isn't alike enough any more stays, even if the button is pressed right after that.
    const setting = next.fill("How alike", 95);
    next.stop();
    await next.press("Recycle 3 files and free 380 B");
    await setting;
    assert.deepEqual([second.plans, next.tiles.length], [[], 3]);
    assert.ok(next.buttons.includes("Recycle 2 files and free 290 B"));
});

test("many groups come on several pages, those first that free the most", async () => {
    const files: Record<string, ReturnType<typeof picture>> = {};
    for (let group = 0; group < 25; group += 1) {
        files[`D:\\Photos\\${group}.jpg`] = picture(1_000 + group, 800, 500);
        files[`D:\\Photos\\${group}, small.jpg`] = picture(1_000 + group, 600, 200 - group);
    }
    const first = await startTwins({ files });
    await first.run(FIND, "D:\\Photos");
    // Each group gets eight waves that no other one has.
    const stored = repainted(first.stored, ({ waves }, width) => {
        const group = width - 1_000;
        waves[group >> 2] = 0xff << (8 * (group % 4));
    });
    const glint = await startTwins({ files, stored });
    const page = await glint.run(FIND, "D:\\Photos");
    assert.deepEqual(page.facts, { Pictures: 50, "Less good ones": 25, "Space they take": { size: 4_700 } });
    /** The first picture, and of the lines over the groups and below them how many there are, the first and the last. */
    const seen = () => {
        const lines = page.texts.filter((text) => /^(#|Page)/.test(text));
        return [page.tiles[0].title, lines.length, lines[0], lines.at(-1)];
    };
    const beginning = ["0.jpg", 21, "#### 1. 2 pictures", "Page 1 of 2"];
    assert.deepEqual(seen(), beginning);
    await page.press("Next");
    assert.deepEqual(seen(), ["20.jpg", 6, "#### 21. 2 pictures", "Page 2 of 2"]);
    await page.press("Back");
    assert.deepEqual(seen(), beginning);
    await page.press("Next");
    // Only what can be seen is recycled. No groups are left for a second page then.
    await page.press("Recycle 5 files and free 890 B");
    assert.equal(glint.paths.length, 45);
    assert.deepEqual(seen(), ["0.jpg", 20, "#### 1. 2 pictures", "#### 20. 2 pictures"]);
});
