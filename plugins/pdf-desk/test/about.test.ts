// "Title and author…": what a PDF says of itself, in the two places where that stands.

import assert from "node:assert/strict";
import { test } from "node:test";
import { aboutOf } from "../pdf/about.ts";
import { unpack, unpacked } from "../pdf/filters.ts";
import { dictOfPage } from "../pdf/pages.ts";
import { dictIn, streamIn } from "../pdf/values.ts";
import { JPEG, jpegWith } from "./drawing.ts";
import { assertSound, book, bytesOf, desk, reading, stream, textIn, textsOn } from "./making.ts";
import { LOCKED } from "./others.ts";

const FILE = "C:\\Letter.pdf";

/** XMP as programs write it: with what it says partly as elements, partly as attributes, and names of its own choice. */
const XMP = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="uuid:1" xmlns:d="http://purl.org/dc/elements/1.1/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/"
 xmlns:xmp="http://ns.adobe.com/xap/1.0/" pdf:Producer="A &amp; B" xmp:CreateDate="2020-05-06T07:08:09+02:00">
<d:title><rdf:Alt><rdf:li xml:lang="x-default">Old &#x201c;title&#x201d;</rdf:li></rdf:Alt></d:title>
<d:creator><rdf:Seq><rdf:li>Ada</rdf:li><rdf:li>Grace</rdf:li></rdf:Seq></d:creator>
<d:rights>Kept as it is</d:rights></rdf:Description></rdf:RDF></x:xmpmeta>
<?xpacket end="w"?>`;

const withXmp = book(1, { catalog: "/Metadata 50 0 R", objects: { 50: stream(XMP, "/Type/Metadata/Subtype/XML") } });

const about = (bytes: Uint8Array) => reading(bytes, aboutOf);

/** The XMP of a file, unpacked. */
const xmpIn = (bytes: Uint8Array) =>
    reading(bytes, async ({ catalog }) => {
        const metadata = await streamIn(catalog, "Metadata");
        return metadata && new TextDecoder().decode(await unpacked(metadata));
    });

test("titles are read in all the ways that a PDF can have a text", async () => {
    const titles = {
        "(Plain \\(one\\) \\\\ \\101\\\nand on)": "Plain (one) \\ Aand on",
        "(\x8dQuoted\x8e \x84 \xa0 5)": "“Quoted” — € 5",
        "<FEFF00DC0062006500720073D83DDCD6>": "Übers📖",
        "(\xff\xfeH\0i\0)": "Hi",
        "(\xef\xbb\xbf\xc3\x9c)": "Ü",
        "(One\r\nTwo\rThree)": "One\nTwo\nThree",
        "( \t )": "",
        "12": "",
    };
    for (const [written, read] of Object.entries(titles)) {
        assert.equal((await about(book(1, { trailer: `/Info<</Title${written}>>` }))).title, read, written);
    }
});

test("dates are read with and without their zone, and broken ones aren't there", async () => {
    const created = async (date: string) =>
        (await about(book(1, { trailer: `/Info<</CreationDate(${date})>>` }))).created;
    assert.deepEqual(await created("D:20261223140506+09'00'"), new Date("2026-12-23T05:05:06Z"));
    assert.deepEqual(await created("D:20261223140506-0130"), new Date("2026-12-23T15:35:06Z"));
    assert.deepEqual(await created("D:20261223140506Z"), new Date("2026-12-23T14:05:06Z"));
    assert.deepEqual(await created("D:2026"), new Date("2026-01-01T00:00:00"));
    assert.equal(await created("D:20269999"), undefined);
    assert.equal(await created("yesterday"), undefined);
});

test("a file that says it only in XMP is understood too, in each of its encodings", async () => {
    const encodings = [XMP, `\xfe\xff${XMP.replace(/[^]/g, "\0$&")}`, `\xff\xfe${XMP.replace(/[^]/g, "$&\0")}`];
    for (const xml of encodings) {
        const file = book(1, {
            catalog: "/Metadata 50 0 R",
            objects: { 50: stream(xml, "/Type/Metadata/Subtype/XML") },
        });
        const { title, author, maker, created } = await about(file);
        assert.deepEqual([title, author, maker], ["Old “title”", "Ada; Grace", "A & B"]);
        assert.deepEqual(created, new Date("2020-05-06T05:08:09Z"));
    }
});

test("a new title stands in both places, and all else stays as it was", async () => {
    const glint = await desk({ files: { [FILE]: withXmp } });
    const page = await glint.run("Title and author…", FILE);
    assert.deepEqual([page.fields.Title, page.fields.Author], ["Old “title”", "Ada; Grace"]);
    await page.fill("Title", "  <New> & Straße 📖 ");
    await page.fill("Author", "Ada; Alan");
    await page.press("Change the file");
    const bytes = glint.bytes(FILE);
    await assertSound(bytes);
    const now = await about(bytes);
    assert.deepEqual([now.title, now.author, now.maker], ["<New> & Straße 📖", "Ada; Alan", "A & B"]);
    assert.ok(now.changed && Math.abs(now.changed.getTime() - Date.now()) < 60_000);
    const xml = (await xmpIn(bytes)) ?? "";
    assert.ok(xml.includes("&#60;New&#62; &#38; Straße 📖</rdf:li>") && !xml.includes("Old"));
    assert.ok(
        xml.includes("<rdf:li>Ada</rdf:li><rdf:li>Alan</rdf:li>") && xml.includes("<d:rights>Kept as it is</d:rights>"),
    );
    assert.deepEqual([page.notices, glint.paths], [["The file is changed"], [FILE]]);
});

test("a title can be taken away", async () => {
    const glint = await desk({ files: { [FILE]: book(1, { trailer: "/Info<</Title(Away)/Author(Ada)>>" }) } });
    const page = await glint.run("Title and author…", FILE);
    await page.fill("Title", "");
    await page.press("Save a copy");
    const { title, author } = await about(glint.bytes("C:\\Letter (2).pdf"));
    assert.deepEqual([title, author], ["", "Ada"]);
    assert.equal((await about(glint.bytes(FILE))).title, "Away");
});

test("everything can be taken out, also what the pictures in the file say", async () => {
    const file = book(1, {
        catalog: "/Metadata 50 0 R/PieceInfo<</Secret(program)>>",
        trailer: "/Info<</Title(Secret title)/Producer(Secret maker)>>/ID[(Secret id)(Secret id)]",
        page: () => "/LastModified(D:2020)/Resources<</Font<</F 3 0 R>>/XObject<</P 20 0 R>>>>",
        objects: {
            20: stream(
                "x",
                "/Type/XObject/Subtype/Image/Width 1/Height 1/BitsPerComponent 8/ColorSpace/DeviceGray/Metadata 51 0 R",
            ),
            50: stream(XMP.replaceAll("Old", "Secret"), "/Type/Metadata"),
            51: stream("Secret camera", "/Type/Metadata"),
        },
    });
    const glint = await desk({ files: { [FILE]: file } });
    const page = await glint.run("Title and author…", FILE);
    await page.fill("Take all of this out", true);
    await page.press("Change the file");
    const bytes = glint.bytes(FILE);
    await assertSound(bytes);
    assert.deepEqual([await xmpIn(bytes), textIn(bytes).includes("Secret")], [undefined, false]);
    const said = await about(bytes);
    assert.deepEqual(Object.values(said).filter(Boolean), []);
    assert.deepEqual(await textsOn(bytes), ["Page 1"]);
});

test("what a camera and other programs have written into a photo goes, and the photo stays as it is", async () => {
    const named = jpegWith(0xe1, "Exif\0\0Secret place", jpegWith(0xed, "Secret name", jpegWith(0xfe, "Secret words")));
    // Some phones write a film of the same moment behind the photo.
    const said = bytesOf(`${textIn(named)}Secret film`);
    const photo = "/Type/XObject/Subtype/Image/Width 8/Height 4/BitsPerComponent 8/ColorSpace/DeviceRGB/Filter";
    const inHex = Array.from(said, (byte) => byte.toString(16).padStart(2, "0")).join("");
    const file = book(1, {
        page: () => "/Resources<</Font<</F 3 0 R>>/XObject<</A 20 0 R/B 21 0 R/C 22 0 R>>>>",
        objects: {
            20: stream(textIn(said), `${photo}/DCTDecode/Metadata 51 0 R`),
            21: stream(inHex, `${photo}[/ASCIIHexDecode/DCTDecode]/DecodeParms[null<</ColorTransform 1>>]`),
            22: stream("\0\0\0\x0exml Secret\0\0\0\x0fjp2cPicture", `${photo}/JPXDecode`),
            51: stream("Secret camera", "/Type/Metadata"),
        },
    });
    const glint = await desk({ files: { [FILE]: file } });
    const page = await glint.run("Title and author…", FILE);
    await page.fill("Take all of this out", true);
    await page.press("Change the file");
    const bytes = glint.bytes(FILE);
    await assertSound(bytes);
    assert.ok(!textIn(bytes).includes("Secret"));
    const photos = await reading(bytes, async ({ pages }) => {
        const things = await dictIn(await dictIn(await dictOfPage(pages[0]), "Resources"), "XObject");
        const all = await Promise.all(["A", "B", "C"].map((name) => streamIn(things, name)));
        return Promise.all(all.map(async (stream) => stream && (await unpack(stream)).bytes));
    });
    assert.deepEqual(photos, [JPEG, JPEG, bytesOf("\0\0\0\x0fjp2cPicture")]);
});

test("in several files only what is typed changes", async () => {
    const files = {
        "C:\\1.pdf": book(1, { trailer: "/Info<</Title(One)/Author(Ada)>>" }),
        "C:\\2.pdf": book(1, { trailer: "/Info<</Title(Two)>>" }),
    };
    const glint = await desk({ files });
    const page = await glint.run("Title and author…", ...Object.keys(files));
    assert.deepEqual(page.rows, [
        ["1.pdf", "One", "Ada", null],
        ["2.pdf", "Two", "", null],
    ]);
    await assert.rejects(page.press("Change the files"));
    await page.fill("Author", "Alan");
    await page.press("Change the files");
    const now = await Promise.all(Object.keys(files).map(async (path) => about(glint.bytes(path))));
    assert.deepEqual(
        now.map(({ title, author }) => [title, author]),
        [
            ["One", "Alan"],
            ["Two", "Alan"],
        ],
    );
    assert.deepEqual(page.notices, ["2 files are changed"]);
});

test("a file that says it all already isn't written", async () => {
    const [one, two] = ["/Title(One)/Author(Ada)", "/Title(Two)"].map((info) =>
        book(1, { trailer: `/Info<<${info}>>` }),
    );
    const glint = await desk({ files: { "C:\\1.pdf": one, "C:\\2.pdf": two } });
    const alone = await glint.run("Title and author…", "C:\\1.pdf");
    await alone.fill("Title", "Uno");
    await alone.fill("Title", "One");
    await assert.rejects(alone.press("Change the file"));
    // Here the page still shows how it was before.
    await alone.fill("Take all of this out", true);
    const takenBack = alone.fill("Take all of this out", false);
    alone.stop();
    await alone.press("Change the file");
    await takenBack;
    assert.deepEqual([glint.bytes("C:\\1.pdf"), alone.notices], [one, []]);

    const both = await glint.run("Title and author…", "C:\\1.pdf", "C:\\2.pdf");
    await both.fill("Author", "Ada");
    await both.press("Change the files");
    assert.deepEqual([glint.bytes("C:\\1.pdf"), both.notices], [one, ["The file is changed"]]);
    assert.equal((await about(glint.bytes("C:\\2.pdf"))).author, "Ada");
});

test("a file is written where only one of the two places says it already", async () => {
    const [info, objects] = ["/Info<</Author(Ada; Grace)/Title(New)>>", { 50: stream(XMP, "/Type/Metadata") }];
    const mixed = book(1, { catalog: "/Metadata 50 0 R", trailer: info, objects });
    const glint = await desk({ files: { [FILE]: mixed, "C:\\2.pdf": book(1) } });
    const page = await glint.run("Title and author…", FILE, "C:\\2.pdf");
    await page.fill("Title", "New");
    await page.press("Change the files");
    assert.deepEqual(page.notices, ["2 files are changed"]);
    assert.match((await xmpIn(glint.bytes(FILE))) ?? "", /<rdf:li xml:lang="x-default">New</);
});

test("a copy that couldn't be written can be tried again, also of a file that says it all already", async () => {
    const files = Object.fromEntries(
        ["One", "Two"].map((title, at) => [`C:\\${at + 1}.pdf`, book(1, { trailer: `/Info<</Title(${title})>>` })]),
    );
    const glint = await desk({ files });
    const page = await glint.run("Title and author…", ...Object.keys(files));
    await page.fill("Title", "Two");
    glint.add("C:\\2.pdf", book(2, { trailer: "/Info<</Title(Two)>>" }));
    await assert.rejects(page.press("Save a copy"), /2\.pdf/);
    glint.add("C:\\2.pdf", files["C:\\2.pdf"]);
    await page.press("Save a copy");
    assert.deepEqual(glint.paths.toSorted(), ["C:\\1 (2).pdf", "C:\\1.pdf", "C:\\2 (2).pdf", "C:\\2.pdf"]);
});

test("a file that would lose its lock is only changed in a copy", async () => {
    const [locked] = Object.values(LOCKED);
    const glint = await desk({ files: { [FILE]: locked } });
    const page = await glint.run("Title and author…", FILE);
    assert.ok(page.texts.includes("“Letter.pdf” is locked against changes. A new file isn't locked"));
    await page.fill("Title", "New");
    await assert.rejects(page.press("Change the file"));
    await page.press("Save a copy");
    assert.deepEqual(glint.bytes(FILE), locked);
    assert.equal((await about(glint.bytes("C:\\Letter (2).pdf"))).title, "New");
});

test("a signed file is only changed in a copy, whichever field of its form says so", async () => {
    // Which kind a field is and what it has can both stand in the one above it.
    const formOf = (above: string, below: string) =>
        book(1, {
            catalog: "/AcroForm<</SigFlags 3/Fields[40 0 R]>>",
            objects: {
                40: `<</T(All)/Kids[41 0 R]${above}>>`,
                41: `<</T(One)/Parent 40 0 R${below}>>`,
                42: "<</Type/Sig/Filter/Adobe.PPKLite/Contents<00>/ByteRange[0 1 2 3]>>",
                43: stream("A long text"),
            },
        });
    const signed = [
        ["", "/FT/Sig/V 42 0 R"],
        ["/FT/Sig", "/V 42 0 R"],
        ["/V 42 0 R", "/FT/Sig"],
    ];
    for (const [above, below] of signed) {
        const file = formOf(above, below);
        const glint = await desk({ files: { [FILE]: file } });
        const page = await glint.run("Title and author…", FILE);
        assert.deepEqual(page.texts, ["“Letter.pdf” is signed. A new file can't have the signature"], above);
        await page.fill("Title", "New");
        await assert.rejects(page.press("Change the file"));
        await page.press("Save a copy");
        assert.deepEqual(glint.bytes(FILE), file);
        assert.ok(!textIn(glint.bytes("C:\\Letter (2).pdf")).includes("ByteRange"), above);
    }
    // One field still waits for its signature, and the others have a text.
    for (const [above, below] of [
        ["/FT/Sig", ""],
        ["/FT/Tx", "/V(Ada)"],
        ["/FT/Tx", "/V 43 0 R"],
    ]) {
        const glint = await desk({ files: { [FILE]: formOf(above, below) } });
        assert.deepEqual((await glint.run("Title and author…", FILE)).texts, [], below);
    }
});

test("a file whose end is missing says so, and what is left of it is only written into a copy", async () => {
    const whole = textIn(book(3));
    // The pages are all there, but only the first one has something on it.
    const broken = bytesOf(whole.slice(0, whole.indexOf("102 0 obj")));
    const glint = await desk({ files: { [FILE]: broken } });
    const page = await glint.run("Title and author…", FILE);
    assert.ok(page.texts.includes("“Letter.pdf” is broken. A new file has only what is left of it"));
    await page.fill("Title", "New");
    await assert.rejects(page.press("Change the file"));
    await page.press("Save a copy");
    assert.deepEqual(glint.bytes(FILE), broken);
    assert.deepEqual(await textsOn(glint.bytes("C:\\Letter (2).pdf")), ["Page 1", "", ""]);
});
