// Opens PDFs as they come: old and new, locked, broken, and with things in them that nobody would expect.

import assert from "node:assert/strict";
import { test } from "node:test";
import { aboutOf } from "../pdf/about.ts";
import { gathered, joined } from "../pdf/bytes.ts";
import { bookmarksOf } from "../pdf/outline.ts";
import { dictOfPage } from "../pdf/pages.ts";
import { dictOf, numbersIn, streamIn } from "../pdf/values.ts";
import { book, bytesOf, objectsOfBook, pdfOf, reading, stream, textIn, textsOn } from "./making.ts";
import { BY_CAIRO, BY_EDGE, LOCKED, WITH_PASSWORD } from "./others.ts";

/** The pages that the plugin finds, by what stands on them, and what is wrong with a file that it can't read. */
const pagesOf = (bytes: Uint8Array): Promise<string[] | string> =>
    textsOn(bytes).catch((error: Error) => error.message);

const THREE = ["Page 1", "Page 2", "Page 3"];

test("the pages come in the order of their tree, with what its branches say of them", async () => {
    const objects = {
        ...objectsOfBook(3),
        2: "<</Type/Pages/Count 3/Rotate 90/MediaBox[0 0 50 60]/Kids[4 0 R 12 0 R]>>",
        4: "<</Type/Pages/Count 2/Parent 2 0 R/CropBox[1 2 3 4]/Kids[13 0 R 11 0 R]>>",
        12: "<</Type/Page/Parent 2 0 R/Contents 102 0 R/Rotate 0>>",
    };
    assert.deepEqual(await textsOn(pdfOf(objects)), ["Page 3", "Page 1", "Page 2"]);
    const boxes = await reading(pdfOf(objects), ({ pages }) =>
        Promise.all(
            pages.map(async (page) => {
                const dict = await dictOfPage(page);
                return [
                    dict.get("Rotate"),
                    ...(await numbersIn(dict, "CropBox")),
                    ...(await numbersIn(dict, "MediaBox")),
                ];
            }),
        ),
    );
    assert.deepEqual(boxes, [
        [90, 1, 2, 3, 4, 0, 0, 200, 100],
        [90, 1, 2, 3, 4, 0, 0, 200, 100],
        [0, 0, 0, 50, 60],
    ]);
});

test("files of other programs open", async () => {
    for (const bytes of [BY_EDGE, BY_CAIRO]) assert.equal(await reading(bytes, async ({ pages }) => pages.length), 2);
    assert.equal(await reading(BY_EDGE, async (pdf) => (await aboutOf(pdf)).title), "Two boxes");
});

test("a file that anybody can read opens, in whatever way it is locked against changes", async () => {
    for (const [way, bytes] of Object.entries(LOCKED)) {
        assert.deepEqual(await textsOn(bytes), ["It is open"], way);
        const [title, isLocked] = await reading(bytes, async (pdf) => [(await aboutOf(pdf)).title, pdf.isLocked]);
        assert.deepEqual([title, isLocked], ["A locked one", true], way);
    }
});

test("a long stream of a locked file is opened part by part, and is just as long as it was", async () => {
    // More than two megabytes, which are read in more than one piece, and a last block that isn't full.
    const long = Uint8Array.from({ length: (2 << 20) + 5 }, (_, at) => (at * at) >> 7);
    const { encrypt, locked } = await lockWithAes();
    const sealed = textIn(await locked(long));
    const objects = {
        1: "<</Type/Catalog/Pages 2 0 R/Metadata 7 0 R>>",
        5: stream(sealed),
        6: encrypt,
        7: stream("<open/>", "/Type/Metadata"),
        11: "<</Type/Page/Parent 2 0 R/Long 5 0 R/Fits 8 0 R>>",
        8: stream(textIn(await locked(long.subarray(0, 32)))),
    };
    const file = pdfOf(objectsOfBook(1, { objects }), { trailer: "/Encrypt 6 0 R" });
    const streams = await reading(file, async ({ catalog, pages }) => {
        const page = await dictOf(pages[0].ref);
        const found = [await streamIn(page, "Long"), await streamIn(page, "Fits"), await streamIn(catalog, "Metadata")];
        return Promise.all(
            found.map(async (one) => one && { size: await one.size(), bytes: await gathered(one.parts()) }),
        );
    });
    const expected = [long, long.slice(0, 32), bytesOf("<open/>")];
    assert.deepEqual(
        streams,
        expected.map((bytes) => ({ size: bytes.length, bytes })),
    );
});

/** What locks a file with AES in the way of Acrobat 9, but for its metadata, so that anybody can open it. */
async function lockWithAes() {
    const [zeros, [proof, opens, key]] = [
        new Uint8Array(16),
        [8, 8, 32].map((length) => new Uint8Array(length).fill(length)),
    ];
    const hash = async (salt: Uint8Array<ArrayBuffer>) => new Uint8Array(await crypto.subtle.digest("SHA-256", salt));
    const seal = async (
        secret: Uint8Array<ArrayBuffer>,
        iv: Uint8Array<ArrayBuffer>,
        bytes: Uint8Array<ArrayBuffer>,
    ) => {
        const imported = await crypto.subtle.importKey("raw", secret, "AES-CBC", false, ["encrypt"]);
        return new Uint8Array(await crypto.subtle.encrypt({ name: "AES-CBC", iv }, imported, bytes));
    };
    const hex = (...parts: Uint8Array[]) =>
        parts.map((part) => `${Array.from(part, (byte) => byte.toString(16).padStart(2, "0")).join("")}`).join("");
    const user = hex(await hash(proof), proof, opens);
    const lockedKey = hex((await seal(await hash(opens), zeros, key)).subarray(0, 32));
    const filters = "/CF<</StdCF<</CFM/AESV3/Length 32>>>>/StmF/StdCF/StrF/StdCF/EncryptMetadata false";
    return {
        encrypt: `<</Filter/Standard/V 5/R 5/Length 256/O<00>/U<${user}>/UE<${lockedKey}>/P -4${filters}>>`,
        locked: async (bytes: Uint8Array<ArrayBuffer>) => {
            const iv = crypto.getRandomValues(new Uint8Array(16));
            return joined([iv, await seal(key, iv, bytes)]);
        },
    };
}

test("a file that needs a password says so", async () => {
    assert.equal(await pagesOf(WITH_PASSWORD), "“Read.pdf” is locked with a password. Unlock it first");
    const foreign = book(1, { trailer: "/Encrypt<</Filter/Adobe.PubSec/V 4>>" });
    assert.equal(await pagesOf(foreign), "“Read.pdf” is locked, and only the program that locked it can open it");
});

test("a file that is locked in a newer way than those of PDF 2.0 isn't opened, as its texts would be nonsense", async () => {
    // This is what ISO/TS 32003 added in 2023. Its key can be found as before.
    const newer = textIn(LOCKED["AES with 256 bits"]).replace("/V 5", "/V 6").replace("/AESV3", "/AESV4");
    assert.ok(newer.includes("/V 6") && newer.includes("/AESV4"));
    assert.equal(await pagesOf(bytesOf(newer)), "“Read.pdf” is locked with a password. Unlock it first");
});

test("what is no PDF says so", async () => {
    assert.equal(await pagesOf(new Uint8Array()), "“Read.pdf” is empty");
    assert.equal(await pagesOf(bytesOf("PK\x03\x04 and so on")), "“Read.pdf” is no PDF");
    assert.equal(await pagesOf(bytesOf("%PDF-1.7\n")), "“Read.pdf” is broken: there is no page left in it");
});

test("of an object that was changed, the last version counts, and one that was deleted is gone", async () => {
    const old = textIn(book(3));
    const table = (at: number) => /startxref\n(\d+)/.exec(old.slice(at))?.[1];
    const changed = `${old}102 0 obj\n${stream("(Changed) Tj")}\nendobj\n`;
    const rows = `102 1\n${`${old.length}`.padStart(10, "0")} 00000 n \n103 1\n0000000000 00001 f \n`;
    const trailer = `trailer\n<</Size 104/Root 1 0 R/Prev ${table(0)}>>\nstartxref\n${changed.length}\n%%EOF\n`;
    assert.deepEqual(await textsOn(bytesOf(`${changed}xref\n${rows}${trailer}`)), ["Page 1", "Changed", ""]);
});

test("a file with a table for old readers and another one for new readers gives what the new ones see", async () => {
    const text = textIn(book(2));
    // The old table says of object 102 that it isn't there, and the stream that `XRefStm` names says where it is.
    const at = text.indexOf("102 0 obj");
    const row = String.fromCharCode(1, at >> 8, at & 255, 0);
    const added = `200 0 obj\n${stream(row, "/Type/XRef/Size 103/Index[102 1]/W[1 2 1]")}\nendobj\n`;
    const rows = text
        .slice(text.indexOf("xref\n"))
        .replace(`${`${at}`.padStart(10, "0")} 00000 n`, "0000000000 00000 f");
    const start = text.indexOf("xref\n") + added.length;
    const hybrid = rows
        .replace("/Root", `/XRefStm ${text.indexOf("xref\n")}/Root`)
        .replace(/startxref\n\d+/, `startxref\n${start}`);
    assert.deepEqual(await textsOn(bytesOf(text.slice(0, text.indexOf("xref\n")) + added + hybrid)), [
        "Page 1",
        "Page 2",
    ]);
});

test("when something stands before the PDF, its table is right from where the PDF begins, or from the file's beginning", async () => {
    const before = "HTTP/1.1 200 OK\r\n\r\n";
    assert.deepEqual(await textsOn(pdfOf(objectsOfBook(3), { before })), THREE);
    const fromFile = textIn(pdfOf(objectsOfBook(3))).replace("%PDF-1.4\n", `${" ".repeat(20)}%PDF-1.4\n`);
    const moved = fromFile.replace(/^(\d{10})(?= 00000 n)/gm, (at) => `${Number(at) + 20}`.padStart(10, "0"));
    const whole = moved.replace(/startxref\n(\d+)/, (_, at) => `startxref\n${Number(at) + 20}`);
    assert.deepEqual(await textsOn(bytesOf(whole)), THREE);
});

test("a table that is right is believed, whatever else in the file looks like an object", async () => {
    const others = Array.from({ length: 30 }, (_, at) => `${at + 1} 0 obj\nnull\nendobj\n`).join("");
    for (const file of [BY_EDGE, BY_CAIRO]) {
        const [, end = ""] = /(startxref[^]*)$/.exec(textIn(file)) ?? [];
        assert.equal(await reading(bytesOf(textIn(file) + others + end), async ({ pages }) => pages.length), 2);
    }
});

test("a file with a wrong table, or without one, is read by what stands in it", async () => {
    // The pages stand in the file in another order than in their tree.
    const tree = "<</Type/Pages/Count 3/Kids[13 0 R 11 0 R 12 0 R]>>";
    const text = textIn(book(3, { objects: { 2: tree } }));
    const shifted = text.replace(/^(\d{10})(?= 00000 n)/gm, (at) => `${Number(at) + 7}`.padStart(10, "0"));
    const broken = {
        "each place is wrong": shifted,
        "the table is somewhere else": text.replace(/startxref\n\d+/, "startxref\n5"),
        "there is no end": text.slice(0, text.indexOf("trailer")),
        "there is nothing behind the objects": text.slice(0, text.indexOf("xref\n")),
        "a line was lost": text.replace("%PDF-1.4\n", "%PDF-1.4"),
        "each line ends in the other way": text.replaceAll("\n", "\r\n"),
    };
    for (const [how, left] of Object.entries(broken)) {
        assert.deepEqual(await textsOn(bytesOf(left)), ["Page 3", "Page 1", "Page 2"], how);
    }
});

test("a file with packed objects is read without its table, too", async () => {
    const text = textIn(BY_CAIRO);
    const broken = {
        "the table is somewhere else": text.replace(/startxref\n\d+/, "startxref\n5"),
        "its rows are of no length": text.replace(/\/W \[[^\]]*\]/, "/W [0 0 0]"),
        "its rows have too few numbers": text.replace(/\/W \[[^\]]*\]/, "/W [1 2]"),
        "nothing says how long its rows are": text.replace("/W [", "/X ["),
    };
    for (const [how, left] of Object.entries(broken)) {
        assert.notEqual(left, text);
        assert.equal(await reading(bytesOf(left), async ({ pages }) => pages.length), 2, how);
    }
});

test("of two packs that have an object the later one counts, and one that stands behind both", async () => {
    const pack = (text: string, number: number) => stream(`102 0 ${text}`, `/Type/ObjStm/N 1/First 6/Name ${number}`);
    const page = (content: number) => `<</Type/Page/Parent 2 0 R/MediaBox[0 0 9 9]/Contents ${content} 0 R>>`;
    const texts = { 200: stream("(old) Tj"), 201: stream("(new) Tj"), 202: stream("(newest) Tj") };
    const objects = {
        ...{ 1: "<</Type/Catalog/Pages 2 0 R>>", 2: "<</Type/Pages/Count 1/Kids[102 0 R]>>", ...texts },
        ...{ 300: pack(page(200), 1), 301: pack(page(201), 2) },
    };
    const withoutTable = (all: Record<number, string>) => bytesOf(textIn(pdfOf(all)).replace(/xref\n0[^]*/, ""));
    assert.deepEqual(await textsOn(withoutTable(objects)), ["new"]);
    const later = `${textIn(withoutTable(objects))}102 0 obj\n${page(202)}\nendobj\n`;
    assert.deepEqual(await textsOn(bytesOf(later)), ["newest"]);
});

test("what was never closed ends where the next object begins", async () => {
    const objects = objectsOfBook(2, {
        objects: { 11: "<</Type/Page/Parent 2 0 R/Contents 101 0 R/MediaBox[0 0 9 9" },
    });
    assert.deepEqual(await textsOn(pdfOf(objects)), ["Page 1", "Page 2"]);
});

test("a file that was cut off gives the pages that are left", async () => {
    const text = textIn(book(3));
    // The tree of the pages is there, but the last page isn't.
    const objects = [11, 101, 12, 102].map((number) =>
        text.slice(text.indexOf(`${number} 0 obj`), text.indexOf("endobj", text.indexOf(`${number} 0 obj`)) + 7),
    );
    assert.deepEqual(await textsOn(bytesOf(`%PDF-1.4\n${objects.join("")}13 0 obj\n<</Type/Pa`)), ["Page 1", "Page 2"]);
});

test("a broken tree isn't taken for a page, as it would hide pages of the other files in a new one", async () => {
    // It says that it is a page, and what it has below it is gone.
    const file = book(2, { objects: { 2: "<</Type/Page/Count 4/Kids[(10) 0 8]>>" } });
    assert.deepEqual(await textsOn(file), ["Page 1", "Page 2"]);
});

test("a file counts as broken when nothing says any more which pages it has, though its table is right", async () => {
    const isBroken = (bytes: Uint8Array) => reading(bytes, async (pdf) => pdf.isBroken);
    assert.equal(await isBroken(book(2)), false);
    assert.equal(await isBroken(book(2, { objects: { 2: "<</Type/Pages/Count 2/Kids[]>>" } })), true);
    assert.equal(await isBroken(book(2, { objects: { 1: "<</Type/Catalog>>" } })), true);
});

test("a stream ends where it does, whatever it says", async () => {
    const wrong = ["/Length 3", "/Length 99999", "/Length -1", "/Length 1e99", "/Length 101 0 R", ""];
    for (const length of wrong) {
        const text = "BT (Page 1) Tj ET";
        const objects = objectsOfBook(1, { objects: { 101: `<<${length}>>\nstream\r\n${text}\nendstream` } });
        assert.deepEqual(await textsOn(pdfOf(objects)), ["Page 1"], length);
    }
});

test("a file that leads round and round is read all the same", async () => {
    const ring = pdfOf({
        ...objectsOfBook(2),
        2: "<</Type/Pages/Count 2/Kids[2 0 R 11 0 R 11 0 R 4 0 R]>>",
        4: "4 0 R",
    });
    assert.deepEqual(await textsOn(ring), ["Page 1", "Page 1"]);
    const tables = textIn(book(1)).replace(/\/Root/, () => `/Prev ${textIn(book(1)).indexOf("xref\n")}/Root`);
    assert.deepEqual(await textsOn(bytesOf(tables)), ["Page 1"]);
    const lists = book(2, {
        catalog: "/Outlines<</First 4 0 R>>/Names<</Dests 5 0 R>>",
        objects: {
            4: "<</Title(Again)/Dest(there)/Next 4 0 R/First 4 0 R>>",
            5: "<</Names[(there)[12 0 R]]/Kids[5 0 R]>>",
        },
    });
    const titles = await reading(lists, async (pdf) => (await bookmarksOf(pdf)).map(({ title }) => title));
    assert.deepEqual(titles, ["Again"]);
});

test("huge numbers in a file cost neither time nor memory", async () => {
    const text = textIn(book(1, { objects: { 2: "<</Type/Pages/Count 999999999999999999999/Kids[11 0 R]>>" } }));
    for (const wild of [
        text.replace(/xref\n0 \d+/, "xref\n0 4294967295"),
        text.replace(/xref\n0 \d+/, "xref\n99999999999999999999 7"),
        text.replace(/\/Size \d+/, "/Size 999999999999"),
        `${"[".repeat(100_000)}${text}`.replace(/^(\[+)(%PDF-1.4\n)/, "$2$1"),
    ]) {
        assert.deepEqual(await textsOn(bytesOf(wild)), ["Page 1"]);
    }
});
