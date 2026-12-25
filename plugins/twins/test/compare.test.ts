// Tests "Compare two folders…".

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "glint/test";
import { touching } from "../finding/files.ts";
import { file, startTwins } from "./twins.ts";

const COMPARE = "Compare two folders…";
const PC = "C:\\Photos";
const STICK = "E:\\Backup";

const files = {
    // Both have it, but one as it was before.
    "C:\\Photos\\Letter.txt": file("Dear Ann, it rains.", 9),
    "E:\\Backup\\Letter.txt": file("Dear Ann,", 2),
    // The same, by the letters that Windows takes for the same, and with another date.
    "C:\\Photos\\2025\\Cat.jpg": file("a cat on a roof", 1),
    "E:\\Backup\\2025\\CAT.JPG": file("a cat on a roof", 5),
    // The same in another place, and by another name.
    "C:\\Photos\\2025\\Dog.jpg": file("a dog in a boat", 1),
    "E:\\Backup\\New\\IMG_7.jpg": file("a dog in a boat", 1),
    "C:\\Photos\\Trips\\Rome\\1.jpg": file("the Tiber", 3),
    "C:\\Photos\\Trips\\Rome\\2.jpg": file("the Forum", 3),
    "C:\\Photos\\Trips\\Plan.txt": file("by train", 3),
    "E:\\Backup\\Old.txt": file("an old list", 1),
};

/** What there is to see, as `Different: 1`. */
function lists(page: Page): string[] {
    const [{ of }] = page.blocks.flatMap(({ form }) => form ?? []);
    return of.map(({ label }: { label: string }) => label);
}

test("it finds what only one folder has, what differs, and what is only elsewhere", async () => {
    const glint = await startTwins({ files });
    const page = await glint.run(COMPARE, PC, STICK);
    assert.equal(page.title, "“Photos” and “Backup”");
    assert.deepEqual(lists(page), ["Only in “Photos”: 1", "Only in “Backup”: 1", "Different: 1", "Elsewhere: 1"]);
    assert.deepEqual(page.facts, { "Files that are the same": 1 });
    // A folder stands for all that is in it.
    assert.deepEqual(
        page.rows.map((row) => row.slice(0, 4)),
        [["Trips", "Photos", 3, 26]],
    );
    await page.fill("Show", "second");
    assert.deepEqual(
        page.rows.map(([name]) => name),
        ["Old.txt"],
    );
    await page.fill("Show", "different");
    assert.deepEqual(
        page.rows.map(([folder, size, , age]) => [folder, size, age]),
        [
            ["Photos", 19, { chip: "Newer" }],
            ["Backup", 9, null],
        ],
    );
    await page.fill("Show", "moved");
    assert.deepEqual(page.rows, [["2025\\Dog.jpg", "New\\IMG_7.jpg", 15]]);
});

test("what is missing in a folder is copied to the same place there", async () => {
    const glint = await startTwins({
        files: { ...files, "C:\\Photos\\2025\\May\\Bee.jpg": "a bee", "E:\\Backup\\2025\\May\\Ant.jpg": "an ant" },
    });
    const page = await glint.run(COMPARE, PC, STICK);
    await page.press("Copy 4 files (31 B) to “Backup”");
    for (const name of ["Trips\\Rome\\1.jpg", "Trips\\Rome\\2.jpg", "Trips\\Plan.txt", "2025\\May\\Bee.jpg"]) {
        assert.equal(glint.text(`${STICK}\\${name}`), glint.text(`${PC}\\${name}`));
    }
    assert.deepEqual([lists(page)[0], page.facts["Files that are the same"]], ["Only in “Photos”: 0", 5]);
    await page.fill("Show", "second");
    await page.press("Copy 2 files (17 B) to “Photos”");
    assert.equal(glint.text("C:\\Photos\\2025\\May\\Ant.jpg"), "an ant");
    // What differs, and what is only elsewhere, is as it was.
    assert.equal(glint.text("E:\\Backup\\Letter.txt"), "Dear Ann,");
    assert.ok(!glint.paths.includes("E:\\Backup\\2025\\Dog.jpg"));
});

test("what is unticked right before the button is pressed isn't copied", async () => {
    const missing = { "C:\\Photos\\a.txt": "alpha", "C:\\Photos\\b.txt": "beta" };
    const glint = await startTwins({ files: { ...missing, "E:\\Backup": null } });
    const page = await glint.run(COMPARE, PC, STICK);
    const unticking = page.untick(0);
    // Glint does that when a button is pressed meanwhile.
    page.stop();
    await page.press("Copy 2 files (9 B) to “Backup”");
    await unticking;
    assert.deepEqual(glint.paths, [...Object.keys(missing), "E:\\Backup\\b.txt"]);
});

test("the person agrees to ten thousand files at a time, as a plan can't have more", async () => {
    const files: Record<string, string> = { "E:\\Backup\\Plan.txt": "by train", "C:\\Photos\\Plan.txt": "by train" };
    for (let photo = 0; photo < 10_100; photo += 1) files[`C:\\Photos\\${photo}.jpg`] = `${photo}`;
    const glint = await startTwins({ files, agrees: () => [0] });
    const page = await glint.run(COMPARE, PC, STICK);
    await page.press("Copy 10,100 files (38 KB) to “Backup”");
    assert.deepEqual(
        glint.plans.map(({ steps }) => steps.length),
        [10_000, 100],
    );
    assert.equal(lists(page)[0], "Only in “Photos”: 10,098");
});

test("a folder that was only renamed isn't missing, but one that has something new in it is", async () => {
    const renamed = {
        "C:\\Photos\\Rome\\1.jpg": "the Tiber",
        "C:\\Photos\\Rome\\2.jpg": "the Forum",
        "E:\\Backup\\Italy\\1.jpg": "the Tiber",
        "E:\\Backup\\Italy\\2.jpg": "the Forum",
    };
    const glint = await startTwins({ files: renamed });
    const page = await glint.run(COMPARE, PC, STICK);
    assert.deepEqual(lists(page), ["Only in “Photos”: 0", "Only in “Backup”: 0", "Different: 0", "Elsewhere: 2"]);

    const more = await startTwins({ files: { ...renamed, "C:\\Photos\\Rome\\3.jpg": "the Pantheon" } });
    const other = await more.run(COMPARE, PC, STICK);
    const elsewhere = other.blocks.find(({ table }) => table).table.columns[3].title;
    assert.deepEqual([other.rows[0].slice(0, 5), elsewhere], [["Rome", "Photos", 3, 2, 30], "Of these elsewhere"]);
});

test("a second copy of a file is elsewhere in the other folder, and what only has its size isn't", async () => {
    const glint = await startTwins({
        files: {
            "C:\\Photos\\Cat.jpg": "a cat",
            "C:\\Photos\\Cat (1).jpg": "a cat",
            "C:\\Photos\\Cat (2).jpg": "a cat",
            "C:\\Photos\\Dog.jpg": "a dog",
            "C:\\Photos\\Dog (1).jpg": "a dog",
            "E:\\Backup\\Cat.jpg": "a cat",
            "E:\\Backup\\Pig.jpg": "a pig",
        },
    });
    const page = await glint.run(COMPARE, PC, STICK);
    assert.deepEqual(lists(page), ["Only in “Photos”: 2", "Only in “Backup”: 1", "Different: 0", "Elsewhere: 2"]);
    await page.fill("Show", "moved");
    assert.deepEqual(page.rows, [
        ["Cat (1).jpg", "Cat.jpg", 5],
        ["Cat (2).jpg", "Cat.jpg", 5],
    ]);
});

test("files with the same size and date count as the same, unless every byte is compared", async () => {
    const glint = await startTwins({ files: { "C:\\Photos\\a.bin": "good", "E:\\Backup\\a.bin": "gone" } });
    const page = await glint.run(COMPARE, PC, STICK);
    assert.ok(page.texts.includes("Both have the same files"));
    await page.press("Compare every byte");
    assert.equal(lists(page)[2], "Different: 1");
    assert.ok(!page.buttons.includes("Compare every byte"));
    // Of the four lists, it shows the one that has something.
    assert.deepEqual([page.fields.Show, page.rows.length], ["different", 2]);
});

test("once every byte is compared, the list that the person looked at is still there, with their ticks", async () => {
    const glint = await startTwins({
        files: {
            "C:\\Photos\\a.bin": "good",
            "E:\\Backup\\a.bin": "gone",
            "C:\\Photos\\New.txt": "new",
            "E:\\Backup\\b.txt": "beta",
            "E:\\Backup\\c.txt": "gamma",
        },
    });
    const page = await glint.run(COMPARE, PC, STICK);
    await page.fill("Show", "second");
    await page.untick(0);
    await page.press("Compare every byte");
    assert.deepEqual([page.fields.Show, page.ticked], ["second", { "missing 1": [1] }]);
    await page.press("Copy 1 file (5 B) to “Photos”");
    assert.ok(!glint.paths.includes("C:\\Photos\\b.txt"));
});

test("what is in a folder that was unticked stays so once the other folder has a part of it", async () => {
    const glint = await startTwins({
        files: {
            "C:\\Photos\\New.txt": "new",
            "C:\\Photos\\Private\\a.txt": "alpha",
            "C:\\Photos\\Private\\b.txt": "beta",
            "D:\\Phone\\Private\\a.txt": "alpha",
            "E:\\Backup": null,
        },
    });
    const names = ({ rows }: Page) => rows.map(([name]) => name);
    const page = await glint.run(COMPARE, PC, STICK);
    assert.deepEqual(names(page), ["New.txt", "Private"]);
    await page.untick(1);
    // Meanwhile, that part comes there from somewhere else.
    const other = await glint.run(COMPARE, "D:\\Phone", STICK);
    await other.press("Copy 1 file (5 B) to “Backup”");
    await page.press("Compare every byte");
    assert.deepEqual([names(page), page.ticked], [["New.txt", "b.txt"], { "missing 0": [0] }]);
});

test("a folder in which something was unticked is so too, once the other folder lacks all of it", () => {
    const isUnwanted = touching(["C:\\Photos\\Private\\b.txt", "C:\\Photos\\Old"]);
    assert.ok(isUnwanted("C:\\Photos\\Private"));
    assert.ok(isUnwanted("C:\\Photos\\Old\\1.txt"));
    assert.ok(!isUnwanted("C:\\Photos\\Private\\a.txt"));
    assert.ok(!isUnwanted("C:\\Photos\\Old times"));
});

test("files that are only online are compared by size and date, and nobody says that they differ in more", async () => {
    const online = (data: string, day: number) => ({ ...file(data, day), isOnline: true });
    const glint = await startTwins({
        files: {
            "C:\\Photos\\Cat.jpg": online("a cat", 1),
            "E:\\Backup\\Cat.jpg": file("a cat", 1),
            "C:\\Photos\\Dog.jpg": online("a dog", 1),
            "E:\\Backup\\Dog.jpg": file("a dog", 2),
        },
    });
    const page = await glint.run(COMPARE, PC, STICK);
    assert.deepEqual(page.facts, { "Files that are the same": 1 });
    assert.equal(page.texts[0], "“Dog.jpg” is only online. Keep it on this PC to have it compared");
    assert.ok(!page.texts.includes("Both have the same files"));
    assert.deepEqual(page.rows, []);
});

test("the other folder can be picked, or be one that was picked before", async () => {
    const glint = await startTwins({ files, picked: ["E:\\Backup\\New"], picks: [null, STICK] });
    const page = await glint.run(COMPARE, PC);
    assert.deepEqual([page.title, page.buttons], ["Compare “Photos”", ["E:\\Backup\\New", "Pick the other folder…"]]);
    await page.press("Pick the other folder…");
    assert.equal(page.title, "Compare “Photos”");
    await page.press("Pick the other folder…");
    assert.equal(page.title, "“Photos” and “Backup”");
    const next = await glint.run(COMPARE, PC);
    assert.deepEqual(next.buttons, ["E:\\Backup\\New", STICK, "Pick the other folder…"]);
    await next.press("E:\\Backup\\New");
    assert.equal(next.title, "“Photos” and “New”");
});

test("two folders with the same name are told apart by where they are", async () => {
    const glint = await startTwins({ files: { "C:\\My\\Old\\Photos\\a.txt": "a", "E:\\My\\Photos\\b.txt": "b" } });
    const page = await glint.run(COMPARE, "C:\\My\\Old\\Photos", "E:\\My\\Photos");
    assert.equal(page.title, "“Old\\Photos” and “My\\Photos”");
    assert.ok(page.buttons.includes("Copy 1 file (1 B) to “My\\Photos”"));
});

test("an empty folder isn't missed", async () => {
    const glint = await startTwins({ files: { "C:\\Photos\\New": null, "E:\\Backup": null } });
    const page = await glint.run(COMPARE, PC, STICK);
    assert.ok(page.texts.includes("Both have the same files"));
});

test("a whole drive is compared without what Windows keeps on it", async () => {
    const glint = await startTwins({
        files: {
            "D:\\a.txt": "a",
            "D:\\System Volume Information\\x": "x",
            "D:\\$RECYCLE.BIN\\y": "y",
            "E:\\a.txt": "a",
            "E:\\new\\b.txt": "b",
        },
    });
    const page = await glint.run(COMPARE, "D:", "E:");
    assert.deepEqual(lists(page).slice(0, 2), ["Only in “D:”: 0", "Only in “E:”: 1"]);
    await page.press("Copy 1 file (1 B) to “D:”");
    assert.equal(glint.text("D:\\new\\b.txt"), "b");
});

test("a folder that can be reached in two ways isn't taken for a backup of itself", async () => {
    // Such as over a link, or a drive that stands for it. Glint knows by this that both are the same.
    const folder = { data: null, id: 1_000 };
    const glint = await startTwins({
        files: {
            "C:\\Photos": folder,
            "C:\\Photos\\Cat.jpg": "a cat",
            "X:\\Photos": folder,
            "X:\\Photos\\Cat.jpg": { sameAs: "C:\\Photos\\Cat.jpg" },
        },
    });
    await assert.rejects(glint.run(COMPARE, PC, "X:\\Photos"), /Both are the same folder/);
});

test("folders that lie in each other can't be compared", async () => {
    const glint = await startTwins({ files });
    await assert.rejects(glint.run(COMPARE, PC, "C:\\Photos\\2025"), /One of these folders is in the other/);
});
