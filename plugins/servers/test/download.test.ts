// Tests what comes from a server: downloads, and a look at a single file.

import assert from "node:assert/strict";
import { test } from "node:test";
import { itemAt } from "glint";
import { madeDav } from "./made-dav.ts";
import { madeS3 } from "./made-s3.ts";
import { bytesOf, manyBytes, names, open, openPlace, startWith, tick, until, type Made } from "./made.ts";

const DOWN = "C:\\Down";
const picks = { files: { "C:\\Down\\": null }, picks: [DOWN, DOWN] };

const FILES = {
    "docs/a.txt": "a text",
    "docs/deep/b.txt": "far down",
    "docs/none/": "",
    "note.txt": "a note",
    "other.txt": "other",
};

for (const [kind, made] of Object.entries({ WebDAV: madeDav, S3: madeS3 })) {
    test(`${kind}: files and whole folders come into the folder that the person picks`, async () => {
        const glint = await startWith(made(FILES), picks);
        const page = await openPlace(glint);
        await tick(page, "docs", "note.txt");
        await page.press("Download…");
        assert.deepEqual(glint.paths.sort(), [
            "C:\\Down\\docs\\a.txt",
            "C:\\Down\\docs\\deep\\b.txt",
            "C:\\Down\\note.txt",
        ]);
        assert.equal(glint.text("C:\\Down\\docs\\deep\\b.txt"), "far down");
        assert.deepEqual(await (await itemAt("C:\\Down\\docs\\none"))?.list(), []);
        assert.ok(page.texts.includes("3 files are in “Down”"));
        assert.ok(page.progress.some(({ text }) => text === "6 files and folders so far"));
        await page.press("Open the folder");
        assert.deepEqual(glint.opened, [DOWN]);
    });

    test(`${kind}: what is on this PC already stays, and what comes gets a number`, async () => {
        const files = { "C:\\Down\\note.txt": "mine", "C:\\Down\\docs\\a.txt": "mine" };
        const glint = await startWith(made(FILES), { ...picks, files });
        const page = await openPlace(glint);
        await tick(page, "docs", "note.txt");
        await page.press("Download…");
        assert.equal(glint.text("C:\\Down\\note.txt"), "mine");
        assert.equal(glint.text("C:\\Down\\note (2).txt"), "a note");
        assert.equal(glint.text("C:\\Down\\docs\\a.txt"), "mine");
        assert.equal(glint.text("C:\\Down\\docs (2)\\a.txt"), "a text");
    });

    test(`${kind}: names that Windows doesn't take are made so that it does`, async () => {
        const glint = await startWith(made({ 'a: "b"?.txt': "1", "con.txt": "2", "dir. /end.": "3" }), picks);
        const page = await openPlace(glint);
        await page.tick(0, 1, 2);
        await page.press("Download…");
        assert.deepEqual(glint.paths.sort(), ["C:\\Down\\_con.txt", "C:\\Down\\a_ _b__.txt", "C:\\Down\\dir._\\end_"]);
    });

    test(`${kind}: a large file is right to the last byte`, async () => {
        const server = made({ "big.bin": "" });
        const bytes = manyBytes(3_000_001);
        server.files.set("big.bin", bytes);
        const glint = await startWith(server, picks);
        const page = await openPlace(glint);
        await page.tick(0);
        await page.press("Download…");
        assert.deepEqual(glint.bytes("C:\\Down\\big.bin"), bytes);
    });

    test(`${kind}: one that fails is named, the others come, and only the rest is tried again`, async () => {
        const server = made(FILES);
        let isBroken = true;
        const instead = ({ method, url }: Request) =>
            isBroken && method === "GET" && url.endsWith("a.txt") ? new Response(null, { status: 403 }) : undefined;
        const glint = await startWith(server, picks, instead);
        const page = await openPlace(glint);
        await tick(page, "docs", "note.txt");
        await page.press("Download…");
        assert.equal(page.title, "Not all is there yet");
        assert.deepEqual(page.texts, ["Files that are done: 2 of 3."]);
        assert.deepEqual(page.rows, [["docs/a.txt", "The server doesn't allow you to do that"]]);
        isBroken = false;
        server.asked.length = 0;
        await page.press("Try the rest again");
        assert.deepEqual(
            server.asked.map((request) => request.replace(/.*\//, "")),
            ["a.txt"],
        );
        assert.equal(glint.text("C:\\Down\\docs\\a.txt"), "a text");
        assert.ok(page.texts.includes("3 files are in “Down”"));
    });

    test(`${kind}: a download that is stopped can go on`, async () => {
        const { promise: answers, resolve } = Promise.withResolvers<void>();
        const server = made(FILES);
        const instead = async ({ method, url }: Request) => {
            if (method === "GET" && url.endsWith("note.txt")) await answers;
            return undefined;
        };
        const glint = await startWith(server, picks, instead);
        const page = await openPlace(glint);
        await tick(page, "note.txt", "other.txt");
        const downloads = page.press("Download…");
        await until(() => glint.paths.includes("C:\\Down\\other.txt"));
        page.stop();
        resolve();
        await downloads;
        assert.deepEqual([page.title, ...page.texts], ["Not all is there yet", "Files that are done: 1 of 2."]);
        assert.ok(!page.blocks.some(({ table }) => table), "nothing has failed");
        await page.press("Try the rest again");
        assert.deepEqual(glint.paths.sort(), ["C:\\Down\\note.txt", "C:\\Down\\other.txt"]);
    });

    test(`${kind}: a look shows a text, a picture, or that there is nothing to see`, async () => {
        const server = made({
            "a.txt": "Grüße",
            "b.png": "PNG",
            "c.bin": "\0\u0001",
        });
        const page = await openPlace(await startWith(server, picks));
        await open(page, "a.txt");
        assert.equal(page.title, "a.txt");
        assert.deepEqual(page.texts, ["```\nGrüße\n```"]);
        await page.press("Back");
        await open(page, "b.png");
        assert.deepEqual(page.pictures, bytesOf("PNG"));
        await page.press("Back");
        await open(page, "c.bin");
        assert.deepEqual(page.texts, ["There is nothing to see of such a file here. Download it to open it"]);
    });

    test(`${kind}: only the beginning of a long text is fetched, and no letter is cut`, async () => {
        const page = await openPlace(await startWith(made({ "long.log": `a${"ü".repeat(50_000)}` }), picks));
        await open(page, "long.log");
        const [text, more] = page.texts;
        assert.equal(text, `\`\`\`\na${"ü".repeat(32_767)}\n\`\`\``);
        assert.equal(more, "This is its beginning.");
        assert.deepEqual(page.facts.Size, { size: 100_001 });
        assert.deepEqual(page.progress.at(-1), { done: 65_536, of: 65_536, text: "long.log" });
    });

    test(`${kind}: a text in UTF-16 is read as one, too`, async () => {
        const server = made({ "a.txt": "" });
        server.files.set("a.txt", Uint8Array.of(0xff, 0xfe, 0x47, 0, 0x72, 0, 0xfc, 0, 0x6e, 0));
        const page = await openPlace(await startWith(server, picks));
        await open(page, "a.txt");
        assert.deepEqual(page.texts, ["```\nGrün\n```"]);
    });

    test(`${kind}: what somebody looks at can be downloaded from there`, async () => {
        const glint = await startWith(made(FILES), picks);
        const page = await openPlace(glint);
        await open(page, "note.txt");
        await page.press("Download…");
        assert.equal(glint.text("C:\\Down\\note.txt"), "a note");
        assert.ok(names(page).includes("docs"), "the folder is there again");
    });
}

/** A server that doesn't say how large its files are. */
function madeWithoutSizes(texts: Record<string, string>): Made {
    const server = madeDav(texts);
    const network = async (request: Request) => {
        const answer = await server.network(request);
        if (answer.status !== 207) return answer;
        return new Response(
            (await answer.text()).replace(/<D:getcontentlength>\d+<\/D:getcontentlength>/g, ""),
            answer,
        );
    };
    return { ...server, network };
}

test("A text whose size the server doesn't say is shown as far as others, and no size is made up", async () => {
    const texts = { "a.txt": "", "b.txt": "b".repeat(65_536), "long.log": `a${"\n".repeat(65_536)}` };
    const page = await openPlace(await startWith(madeWithoutSizes(texts), picks));
    for (const [name, isWhole] of Object.entries({ "a.txt": true, "b.txt": true, "long.log": false })) {
        await open(page, name);
        assert.equal(page.texts.includes("This is its beginning."), !isWhole, name);
        assert.deepEqual(Object.keys(page.facts), ["Changed"]);
        await page.press("Back");
    }
    assert.deepEqual(page.progress.at(-1), { text: "long.log" });
    await tick(page, "a.txt", "b.txt");
    await page.press("Delete…");
    assert.deepEqual(Object.keys(page.facts), ["Files", "Folders"]);
});

test("A picture whose size the server doesn't say is shown, and isn't fetched on and on", async () => {
    const server = madeWithoutSizes({ "a.png": "PNG", "huge.png": "" });
    server.files.set("huge.png", new Uint8Array(40 << 20));
    const page = await openPlace(await startWith(server, picks));
    await open(page, "a.png");
    assert.deepEqual(page.pictures, bytesOf("PNG"));
    await page.press("Back");
    await open(page, "huge.png");
    assert.deepEqual(page.texts, ["There is nothing to see of such a file here. Download it to open it"]);
    // Each part of it has 1 MiB, and with the 33rd it is too large.
    assert.equal(page.progress.filter(({ text }) => text === "huge.png").length, 33);
});

test("A download whose size the server doesn't say names the file, and not how much there is of it", async () => {
    const glint = await startWith(madeWithoutSizes({ "a.txt": "a text" }), picks);
    const page = await openPlace(glint);
    await tick(page, "a.txt");
    await page.press("Download…");
    assert.equal(glint.text("C:\\Down\\a.txt"), "a text");
    assert.deepEqual(page.progress.at(-1), { text: "a.txt" });
});

test("When the person picks no folder, nothing is downloaded", async () => {
    const server = madeDav(FILES);
    const glint = await startWith(server, { ...picks, picks: [null] });
    const page = await openPlace(glint);
    await tick(page, "note.txt");
    await page.press("Download…");
    assert.equal(page.title, "Cloud");
    assert.ok(!server.asked.some((request) => request.startsWith("GET")));
});

test("A program isn't written, as Glint doesn't let a plugin do that, and the person hears why", async () => {
    const glint = await startWith(madeDav({ "setup.exe": "MZ", "note.txt": "a note" }), picks);
    const page = await openPlace(glint);
    await page.tick(0, 1);
    await page.press("Download…");
    assert.deepEqual(page.rows, [
        ["setup.exe", "Glint doesn't let a plugin write files of this type, as they can be programs"],
    ]);
    assert.deepEqual(glint.paths, ["C:\\Down\\note.txt"]);
});

test("When the server goes away, the page says so and keeps what is done", async () => {
    const instead = ({ method, url }: Request) => {
        if (method === "GET" && url.endsWith("other.txt")) throw new Error("The connection broke off");
        return undefined;
    };
    const glint = await startWith(madeDav(FILES), picks, instead);
    const page = await openPlace(glint);
    await tick(page, "note.txt", "other.txt");
    await assert.rejects(page.press("Download…"), /The connection broke off/);
    assert.equal(page.title, "Not all is there yet");
    assert.deepEqual(page.rows, [["other.txt", "The connection broke off"]]);
    assert.deepEqual(glint.paths, ["C:\\Down\\note.txt"]);
});
