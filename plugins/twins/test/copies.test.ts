// Tests "Find twins…".

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "glint/test";
import { file, startTwins, until } from "./twins.ts";

const FIND = "Find twins…";

/** The names in the table, with a tick before those that are to go. */
function shown(page: Page): string[] {
    const [ticked = []] = Object.values(page.ticked);
    return page.rows.map(([name], row) => (ticked.includes(row) ? `✓ ${name}` : name));
}

const holiday = {
    "D:\\Photos\\Cat.jpg": file("a cat on a roof", 5),
    "D:\\Photos\\2025\\Cat - Copy.jpg": file("a cat on a roof", 5),
    "D:\\Photos\\old\\IMG_0001.jpg": file("a cat on a roof", 3),
    "D:\\Photos\\Dog.jpg": file("a dog in a boat", 1),
    "D:\\Photos\\Note.txt": file("milk", 1),
    "D:\\Photos\\2025\\Milk.txt": file("milk", 2),
};

test("files with the same content are found by any name, those first that waste the most", async () => {
    const glint = await startTwins({ files: holiday });
    const page = await glint.run(FIND, "D:\\Photos");
    assert.equal(page.title, "Twins in “Photos”");
    assert.deepEqual(shown(page), ["IMG_0001.jpg", "✓ Cat.jpg", "✓ Cat - Copy.jpg", "Note.txt", "✓ Milk.txt"]);
    assert.deepEqual(
        page.rows.map(([, folder]) => folder),
        ["Photos\\old", "Photos", "Photos\\2025", "Photos", "Photos\\2025"],
    );
    assert.deepEqual(page.facts, { Files: 6, Copies: 3, "Space they take": { size: 34 } });
    assert.ok(page.buttons.includes("Recycle 3 files and free 34 B"));
});

test("the group that wastes the most comes first, even when another one was found before it", async () => {
    // There are more files with 10 letters, so these are compared first. But one of them is another one.
    const files = {
        "D:\\a\\1.txt": "ten letter",
        "D:\\a\\2.txt": "ten letter",
        "D:\\a\\3.txt": "not these.",
        "D:\\a\\4.txt": "fifteen letters",
        "D:\\a\\5.txt": "fifteen letters",
    };
    const glint = await startTwins({ files });
    const page = await glint.run(FIND, "D:\\a");
    assert.deepEqual(shown(page), ["4.txt", "✓ 5.txt", "1.txt", "✓ 2.txt"]);
});

test("files of one size that differ somewhere aren't taken for copies", async () => {
    // Both ends are compared first, and then what is between, 16 MB at a time.
    const large = (at: number) => {
        const bytes = new Uint8Array((16 << 20) + 200_000);
        bytes[at] = 1;
        return file(bytes);
    };
    const files = {
        "D:\\a\\start.bin": large(0),
        "D:\\a\\middle.bin": large(9_000_000),
        "D:\\a\\late.bin": large((16 << 20) + 70_000),
        "D:\\a\\end.bin": large((16 << 20) + 199_999),
        "D:\\a\\late too.bin": large((16 << 20) + 70_000),
        "D:\\a\\later.bin": large((16 << 20) + 90_000),
    };
    const glint = await startTwins({ files });
    const page = await glint.run(FIND, "D:\\a");
    assert.deepEqual(shown(page), ["late.bin", "✓ late too.bin"]);
});

test("a file that is only online isn't downloaded to compare it, and the person hears of that", async () => {
    const online = { ...file("a cat"), isOnline: true };
    const alone = { ...file("nothing else has this size"), isOnline: true };
    const files = { "D:\\a\\1.txt": file("a cat"), "D:\\a\\2.txt": file("a cat"), "D:\\a\\3.txt": online };
    const glint = await startTwins({ files: { ...files, "D:\\a\\4.txt": alone } });
    const page = await glint.run(FIND, "D:\\a");
    assert.deepEqual(shown(page), ["1.txt", "✓ 2.txt"]);
    assert.deepEqual(page.texts, ["“3.txt” is only online. Keep it on this PC to have it compared"]);
});

test("a folder that can't be read is named, and nobody says then that no two files are the same", async () => {
    const files = {
        "D:\\a\\1.txt": "a cat",
        "D:\\a\\Secret": { data: null, fails: "Access is denied" },
        "D:\\a\\Secret\\2.txt": "a cat",
    };
    const glint = await startTwins({ files });
    const page = await glint.run(FIND, "D:\\a");
    assert.deepEqual(page.texts, ["“Secret” can't be read"]);
    assert.deepEqual(page.facts, { Files: 1, Copies: 0, "Space they take": { size: 0 } });
    // Whoever leaves it out doesn't have to hear of it.
    await page.fill("Folders to skip", "Secret");
    await page.press("Look again");
    assert.deepEqual(page.texts, ["No two files are the same"]);
});

test("it says so when no two files are the same, and empty files don't count as copies", async () => {
    const glint = await startTwins({ files: { "D:\\a\\1.txt": "", "D:\\a\\2.txt": "", "D:\\a\\3.txt": "one" } });
    const page = await glint.run(FIND, "D:\\a");
    assert.deepEqual(page.texts, ["No two files are the same"]);
    assert.deepEqual(page.rows, []);
});

test("a folder that lies in another chosen one is looked at once, or each file in it would be its own copy", async () => {
    const files = { "D:\\Photos\\2025\\Cat.jpg": "a cat", "D:\\Photos\\2025\\Dog.jpg": "a dog on a roof" };
    const glint = await startTwins({ files });
    const page = await glint.run(FIND, "D:\\Photos", "D:\\Photos\\2025");
    assert.deepEqual([page.title, page.facts], ["Twins in “Photos”", { Files: 2 }]);
});

test("a file that can be reached in two ways isn't its own copy, as nothing would be left of it", async () => {
    // Such as over a drive that stands for a folder, or by a second name in the same one.
    const files = {
        "D:\\Photos\\Cat.jpg": "a cat",
        "X:\\Cat.jpg": { sameAs: "D:\\Photos\\Cat.jpg" },
        "D:\\Photos\\Dog.jpg": "a dog on a roof",
        "D:\\Photos\\Dog (1).jpg": "a dog on a roof",
        "X:\\Dog.jpg": { sameAs: "D:\\Photos\\Dog.jpg" },
        "X:\\Dog (1).jpg": { sameAs: "D:\\Photos\\Dog (1).jpg" },
    };
    const glint = await startTwins({ files });
    const page = await glint.run(FIND, "D:\\Photos", "X:");
    assert.deepEqual(shown(page), ["Dog.jpg", "✓ Dog (1).jpg"]);
    assert.deepEqual(page.facts, { Files: 6, Copies: 1, "Space they take": { size: 15 } });
});

test("folders with the same name are told apart by where they are", async () => {
    const files = { "C:\\Me\\Photos\\Cat.jpg": "a cat", "E:\\Photos\\2025\\Cat.jpg": "a cat" };
    const glint = await startTwins({ files });
    const page = await glint.run(FIND, "C:\\Me\\Photos", "E:\\Photos");
    assert.equal(page.title, "Twins in 2 folders");
    assert.deepEqual(
        page.rows.map(([, folder]) => folder),
        ["Me\\Photos", "E:\\Photos\\2025"],
    );
});

test("kinds, sizes and folders to skip can be set, and are there again the next time", async () => {
    const files = {
        "D:\\a\\1.iso": file("x".repeat(200_000)),
        "D:\\a\\2.iso": file("x".repeat(200_000)),
        "D:\\a\\3.zip": file("x".repeat(200_000)),
        "D:\\a\\small.iso": file("x"),
        "D:\\a\\small too.iso": file("x"),
        "D:\\a\\Old things\\4.iso": file("x".repeat(200_000)),
    };
    const glint = await startTwins({ files });
    const page = await glint.run(FIND, "D:\\a");
    assert.equal(page.facts.Copies, 4);
    await page.fill("Look for", "Other types");
    await page.fill("Types", ".ISO; *.img");
    await page.fill("At least", "100 KB");
    await page.fill("Folders to skip", "old things, node_modules");
    await page.press("Look again");
    assert.deepEqual(shown(page), ["1.iso", "✓ 2.iso"]);
    assert.ok(!page.buttons.includes("Look again"));
    const next = await glint.run(FIND, "D:\\a");
    assert.deepEqual(shown(next), ["1.iso", "✓ 2.iso"]);
});

test("the oldest, the newest, the one with the shortest path or the one in a folder is kept", async () => {
    const glint = await startTwins({ files: holiday });
    const page = await glint.run(FIND, "D:\\Photos");
    await page.fill("Keep", "The newest");
    assert.deepEqual(shown(page), ["Cat.jpg", "✓ Cat - Copy.jpg", "✓ IMG_0001.jpg", "Milk.txt", "✓ Note.txt"]);
    await page.fill("Keep", "The one with the shortest path");
    assert.deepEqual(shown(page), ["Cat.jpg", "✓ IMG_0001.jpg", "✓ Cat - Copy.jpg", "Note.txt", "✓ Milk.txt"]);
    await page.fill("Keep", "The one in a folder");
    await page.fill("Folder", "Photos\\2025");
    assert.deepEqual(shown(page), ["Cat - Copy.jpg", "✓ IMG_0001.jpg", "✓ Cat.jpg", "Milk.txt", "✓ Note.txt"]);
    await page.fill("Folder", "Photos\\old");
    assert.deepEqual(shown(page).slice(3), ["Note.txt", "✓ Milk.txt"]);
});

test("what is ticked goes to the Recycle Bin once the person agrees, and then it's off the page", async () => {
    let isAgreed = false;
    const glint = await startTwins({ files: holiday, agrees: () => isAgreed });
    const page = await glint.run(FIND, "D:\\Photos");
    await page.press("Recycle 3 files and free 34 B");
    assert.equal(page.rows.length, 5);
    isAgreed = true;
    await page.press("Recycle 3 files and free 34 B");
    assert.deepEqual(glint.plans.at(-1), {
        title: "Recycle 3 files",
        steps: ["Cat.jpg", "2025\\Cat - Copy.jpg", "2025\\Milk.txt"].map((path) => ({
            recycle: `D:\\Photos\\${path}`,
        })),
    });
    assert.deepEqual(page.rows, []);
    assert.ok(page.texts.includes("34 B are in the Recycle Bin, and free once it is emptied"));
});

test("when others are to be kept right before the button is pressed, the page first shows which ones go now", async () => {
    const glint = await startTwins({ files: holiday });
    const page = await glint.run(FIND, "D:\\Photos");
    const choosing = page.fill("Keep", "The newest");
    // Glint does that when a button is pressed meanwhile.
    page.stop();
    await page.press("Recycle 3 files and free 34 B");
    await choosing;
    assert.deepEqual([glint.plans, shown(page).slice(3)], [[], ["Milk.txt", "✓ Note.txt"]]);
    await page.press("Recycle 3 files and free 34 B");
    assert.ok(glint.paths.includes("D:\\Photos\\2025\\Milk.txt"));
});

test("when all copies of a file are ticked it warns, and the button waits until the person wants even that", async () => {
    const glint = await startTwins({ files: holiday });
    const page = await glint.run(FIND, "D:\\Photos");
    await page.tick(0);
    assert.ok(page.texts.includes("All copies of “IMG_0001.jpg” are ticked, so nothing would be left of it"));
    await assert.rejects(page.press("Recycle 4 files and free 49 B"), /can't be pressed/);
    await page.fill("Recycle the last ones, too", true);
    // Another tick is another question.
    await page.tick(3);
    assert.ok(page.texts.some((text) => text.startsWith("In 2 groups all files are ticked")));
    await assert.rejects(page.press("Recycle 5 files and free 53 B"), /can't be pressed/);
    await page.fill("Recycle the last ones, too", true);
    await page.press("Recycle 5 files and free 53 B");
    assert.deepEqual(glint.paths, ["D:\\Photos\\Dog.jpg"]);
});

test("one of a group can be kept in place of the others, with a right click on it", async () => {
    const glint = await startTwins({ files: holiday });
    const page = await glint.run(FIND, "D:\\Photos");
    assert.deepEqual(page.menu(1), ["Keep only this one"]);
    await page.choose("Keep only this one", 1);
    const all = ["✓ IMG_0001.jpg", "Cat.jpg", "✓ Cat - Copy.jpg", "Note.txt", "✓ Milk.txt"];
    assert.deepEqual(shown(page), all);
    assert.ok(page.buttons.includes("Recycle 3 files and free 34 B"));
    // Other ticks of the group don't count then.
    await page.untick(0);
    await page.untick(2);
    await page.choose("Keep only this one", 1);
    assert.deepEqual(shown(page), all);
});

test("a copy that has changed since stays, and so do all when the one to keep is gone", async () => {
    const files = {
        "D:\\a\\1.txt": file("the same", 1),
        "D:\\a\\2.txt": file("the same", 2),
        "D:\\a\\3.txt": file("the same", 3),
        "D:\\a\\4.md": file("also the same", 1),
        "D:\\a\\5.md": file("also the same", 2),
    };
    const glint = await startTwins({ files, picked: ["D:\\a"], agrees: () => true });
    const first = await glint.run(FIND, "D:\\a");
    const second = await glint.run(FIND, "D:\\a");
    // The first page recycles what the second one wants to keep.
    await first.fill("Keep", "The newest");
    await first.press("Recycle 3 files and free 29 B");
    await second.press("Recycle 3 files and free 29 B");
    assert.deepEqual(glint.paths, ["D:\\a\\3.txt", "D:\\a\\5.md"]);
    assert.equal(glint.plans.length, 1);
    assert.ok(second.texts.some((text) => text.startsWith("3 files have changed since they were compared")));
});

test("copies come in while it looks, and it can be stopped without losing them", async () => {
    const files: Record<string, string> = {};
    for (let pair = 0; pair < 20_000; pair += 1) {
        const text = `${pair}`.padEnd(6 + (pair % 100));
        Object.assign(files, { [`D:\\a\\${pair}.txt`]: text, [`D:\\a\\${pair} (2).txt`]: text });
    }
    const glint = await startTwins({ files });
    const page = glint.begin(FIND, "D:\\a");
    await until(() => page.rows.length > 0);
    const { Copies: soFar } = page.facts;
    await page.press("Stop looking");
    await page.done;
    assert.ok(page.texts.includes("It was stopped before it had seen everything"));
    assert.ok(page.facts.Copies >= soFar && page.facts.Copies < 20_000);
    assert.ok(!page.buttons.includes("Stop looking"));
});
