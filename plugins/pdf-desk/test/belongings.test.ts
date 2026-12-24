// What belongs to pages goes with them: links, bookmarks, fields, names, layers and attachments.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "glint/test";
import type { Pdf } from "../pdf/file.ts";
import { labelsOf } from "../pdf/labels.ts";
import { leadsIn, type Lead } from "../pdf/leads.ts";
import { bookmarksOf, type Bookmark } from "../pdf/outline.ts";
import { dictOfPage } from "../pdf/pages.ts";
import { textOf } from "../pdf/text.ts";
import { dictIn, dictOf, isRef, listIn, nameIn, numberIn, textIn as textAt, type Dict } from "../pdf/values.ts";
import { assertSound, book, desk, reading, stream, textIn } from "./making.ts";

const [A, B] = ["C:\\A.pdf", "C:\\B.pdf"];

/** What comes of `files` when the person does `work` on the page of "Arrange pages…", and saves it. */
async function arranged(files: Record<string, Uint8Array>, work: (page: Page) => Promise<void>): Promise<Uint8Array> {
    const glint = await desk({ files });
    const page = await glint.run("Arrange pages…", ...Object.keys(files));
    await page.fill("Name of the new file", "New");
    await work(page);
    await page.press("Save");
    await assertSound(glint.bytes("C:\\New.pdf"));
    return glint.bytes("C:\\New.pdf");
}

/** Takes these tiles out, by their numbers from 0 on. */
const without =
    (...tiles: number[]) =>
    async (page: Page) => {
        await page.tick(...tiles);
        await page.press("Take out");
    };

/** The number of the page that something leads to. */
const numberOf = (pdf: Pdf, lead: Lead): number | string =>
    typeof lead === "string"
        ? lead
        : (pdf.pages.find(({ ref }) => ref.number === lead.page.number)?.number ?? "nothing");

/** Where the links on each page lead. */
const linksIn = (bytes: Uint8Array) =>
    reading(bytes, async (pdf) => {
        const leadOf = await leadsIn(pdf);
        const linksOn = async (page: Dict) =>
            Promise.all(
                (await listIn(page, "Annots")).map(async (link) => numberOf(pdf, await leadOf((await dictOf(link))!))),
            );
        return Promise.all(pdf.pages.map(async (page) => linksOn(await dictOfPage(page))));
    });

/** The bookmarks as lines: how deep each is, its title, and the page that it leads to. */
const bookmarksIn = (bytes: Uint8Array) =>
    reading(bytes, async (pdf) => {
        const lines = (bookmarks: readonly Bookmark[], depth: number): string[] =>
            bookmarks.flatMap(({ title, lead, kids }) => [
                `${"  ".repeat(depth)}${title}: ${numberOf(pdf, lead)}`,
                ...lines(kids, depth + 1),
            ]);
        return lines(await bookmarksOf(pdf), 0);
    });

/** A link to `where`, as part of an object. */
const link = (where: string) => `<</Type/Annot/Subtype/Link/Rect[0 0 9 9]${where}>>`;

test("a link leads to the same page wherever that is now, and goes when the page is gone", async () => {
    // One says which page it is by its number, as in links to other files.
    const where = ["/Dest[13 0 R/Fit]", "/A<</S/URI/URI(https://example.com)>>", "/Dest[1/Fit]"];
    const links = `20 0 R ${where.map(link).join("")}`;
    const file = book(3, {
        page: (number) => (number === 1 ? `/Annots[${links}]` : ""),
        objects: { 20: link("/A<</S/GoTo/D[12 0 R/XYZ 0 50 null]>>") },
    });
    assert.deepEqual(await linksIn(file), [[2, 3, "outside", 2], [], []]);
    assert.deepEqual(await linksIn(await arranged({ [A]: file }, (page) => page.order(2, 1, 0))), [
        [],
        [],
        [2, 1, "outside", 2],
    ]);
    assert.deepEqual(await linksIn(await arranged({ [A]: file }, without(1))), [[2, "outside"], []]);
});

test("what gives only the number of a page, as the links of Word 2007 do, leads to the same page in any order", async () => {
    const file = book(3, {
        catalog: "/Outlines 30 0 R",
        page: (number) => (number === 1 ? `/Annots[20 0 R ${link("/A<</S/GoTo/D[2/Fit]>>")}]` : ""),
        objects: {
            20: link("/Dest[1/XYZ 0 50 0]"),
            30: "<</First 31 0 R/Last 31 0 R/Count 1>>",
            31: "<</Title(Two)/Parent 30 0 R/Dest[1/Fit]>>",
        },
    });
    const saved = await arranged({ [A]: file }, (page) => page.order(1, 2, 0));
    assert.deepEqual(await linksIn(saved), [[], [], [1, 2]]);
    assert.deepEqual(await bookmarksIn(saved), ["Two: 1"]);
});

test("a link that also leads to a chapter as screen readers know it doesn't take the texts of all pages along", async () => {
    const file = book(3, {
        page: (number) => (number === 1 ? `/Annots[${link("/A<</S/GoTo/D[12 0 R/Fit]/SD[20 0 R/Fit]>>")}]` : ""),
        objects: {
            20: "<</Type/StructElem/S/H1/P 21 0 R/Pg 12 0 R/K 0>>",
            21: "<</Type/StructElem/S/Document/K[20 0 R 22 0 R]>>",
            22: "<</Type/StructElem/S/P/P 21 0 R/Pg 13 0 R/ActualText(What page 3 said)>>",
        },
    });
    const left = await arranged({ [A]: file }, without(2));
    assert.deepEqual(await linksIn(left), [[2], []]);
    const actions = await reading(left, async ({ pages }) => {
        const [first] = await listIn(await dictOfPage(pages[0]), "Annots");
        return [...((await dictIn(await dictOf(first), "A"))?.keys() ?? [])];
    });
    assert.deepEqual(actions.sort(), ["D", "S"]);
});

test("a link by a name leads on, however the names stand in the file", async () => {
    const catalog = "/Dests<</Old 21 0 R>>/Names<</Dests<</Kids[<</Limits[(a)(z)]/Names[(new) 22 0 R]>>]>>>>";
    const file = book(3, {
        catalog,
        page: (number) =>
            number === 3
                ? `/Annots[${link("/Dest/Old")}${link("/A<</S/GoTo/D(new)>>")}${link("/Dest(none)")}20 0 R]`
                : "",
        objects: { 20: link("/Dest(new)"), 21: "[11 0 R/Fit]", 22: "<</D[12 0 R/Fit]>>" },
    });
    assert.deepEqual((await linksIn(file))[2], [1, 2, "nowhere", 2]);
    const both = await arranged({ [A]: file, [B]: file }, async () => {});
    assert.deepEqual(await linksIn(both), [[], [], [1, 2, 2], [], [], [4, 5, 5]]);
});

test("bookmarks lead to their pages, and one whose page is gone stays while it has others below it", async () => {
    const file = book(4, {
        catalog: "/Outlines 30 0 R",
        objects: {
            30: "<</First 31 0 R/Last 34 0 R/Count 4>>",
            31: "<</Title(One)/Parent 30 0 R/Next 34 0 R/First 32 0 R/Last 33 0 R/Count 2/Dest[11 0 R/Fit]>>",
            32: "<</Title(One a)/Parent 31 0 R/Next 33 0 R/A<</S/GoTo/D[12 0 R/Fit]>>>>",
            33: "<</Title<FEFF004F006E0065002000FC>/Parent 31 0 R/Prev 32 0 R/Dest[13 0 R/Fit]>>",
            34: "<</Title(Two)/Parent 30 0 R/Prev 31 0 R/Dest[14 0 R/Fit]>>",
        },
    });
    assert.deepEqual(await bookmarksIn(file), ["One: 1", "  One a: 2", "  One ü: 3", "Two: 4"]);
    const left = await arranged({ [A]: file }, without(0, 1, 3));
    assert.deepEqual(await bookmarksIn(left), ["One: 1", "  One ü: 1"]);
    const joined = await arranged({ [A]: file, [B]: book(1) }, async () => {});
    assert.deepEqual(await bookmarksIn(joined), [
        "A: 1",
        "  One: 1",
        "    One a: 2",
        "    One ü: 3",
        "  Two: 4",
        "B: 5",
    ]);
    // How many lines a reader shows: below each file none until somebody opens it, which the minus says.
    assert.deepEqual(
        [await countsIn(left), await countsIn(joined)],
        [
            [2, 1],
            [2, -4],
        ],
    );
});

test("a bookmark that opens something else goes along with a whole file, and not with some of its pages", async () => {
    const file = book(2, {
        catalog: "/Outlines 30 0 R",
        objects: {
            30: "<</First 31 0 R/Last 33 0 R>>",
            31: "<</Title(One)/Parent 30 0 R/Next 32 0 R/Dest[11 0 R/Fit]>>",
            32: "<</Title(Web)/Parent 30 0 R/Prev 31 0 R/Next 33 0 R/A<</S/URI/URI(https://example.com)>>>>",
            33: "<</Title(Only words)/Parent 30 0 R/Prev 32 0 R>>",
        },
    });
    const joined = await arranged({ [A]: file, [B]: book(1) }, async () => {});
    assert.deepEqual(await bookmarksIn(joined), [
        "A: 1",
        "  One: 1",
        "  Web: outside",
        "  Only words: outside",
        "B: 3",
    ]);
    const address = await reading(joined, async (pdf) => {
        const [{ kids }] = await bookmarksOf(pdf);
        return textAt(await dictIn(kids[1].look, "A"), "URI");
    });
    assert.equal(address && textIn(address), "https://example.com");
    assert.deepEqual(await bookmarksIn(await arranged({ [A]: file }, without(1))), ["One: 1"]);
});

/** What the outline says of its lines, and what its first bookmark does. */
const countsIn = (bytes: Uint8Array) =>
    reading(bytes, async ({ catalog }) => {
        const outline = await dictIn(catalog, "Outlines");
        return [await numberIn(outline, "Count"), await numberIn(await dictIn(outline, "First"), "Count")];
    });

/** The fields of a form as `name = value`, each with how many places it is drawn at. */
const fieldsIn = (bytes: Uint8Array) =>
    reading(bytes, async ({ catalog }) => {
        const fields = await listIn(await dictIn(catalog, "AcroForm"), "Fields");
        return Promise.all(
            fields.map(async (field) => {
                const dict = await dictOf(field);
                const [name, value] = [await textAt(dict, "T"), await textAt(dict, "V")];
                return `${name && textOf(name)} = ${value && textOf(value)}, ${(await listIn(dict, "Kids")).length}`;
            }),
        );
    });

test("fields keep what is filled in, and those of two files with one name get two", async () => {
    const formOf = (value: string) =>
        book(2, {
            catalog: "/AcroForm<</Fields[40 0 R 41 0 R]/DA(/F 0 Tf)/CO[40 0 R]/DR<</Font<</F 3 0 R>>>>>>",
            page: (number) => (number === 1 ? "/Annots[40 0 R 42 0 R]" : "/Annots[43 0 R]"),
            objects: {
                40: `<</Type/Annot/Subtype/Widget/FT/Tx/T(Name)/V(${value})/Rect[0 0 9 9]/P 11 0 R>>`,
                41: `<</FT/Tx/T(Town)/V(Here)/Kids[42 0 R 43 0 R]>>`,
                42: "<</Type/Annot/Subtype/Widget/Parent 41 0 R/Rect[0 0 9 9]/P 11 0 R>>",
                43: "<</Type/Annot/Subtype/Widget/Parent 41 0 R/Rect[0 0 9 9]/P 12 0 R>>",
            },
        });
    const files = { [A]: formOf("Ada"), [B]: formOf("Grace") };
    const joined = await arranged(files, async () => {});
    assert.deepEqual(await fieldsIn(joined), [
        "Name = Ada, 0",
        "Town = Here, 2",
        "Name (2) = Grace, 0",
        "Town (2) = Here, 2",
    ]);
    // In which order they are worked out, and the fonts that they are written with.
    const rest = async (bytes: Uint8Array) =>
        reading(bytes, async ({ catalog }) => {
            const form = await dictIn(catalog, "AcroForm");
            const fonts = await dictIn(await dictIn(form, "DR"), "Font");
            return [(await listIn(form, "CO")).length, fonts?.has("F")];
        });
    assert.deepEqual([await looksIn(joined), await rest(joined)], [Array(4).fill(["/F 0 Tf", undefined]), [2, true]]);
    // Of what is only on the first page, nothing is left, and the other field is drawn once.
    const second = await arranged({ [A]: files[A] }, without(0));
    assert.deepEqual([await fieldsIn(second), await rest(second)], [["Town = Here, 1"], [0, true]]);
    assert.deepEqual(await looksIn(second), [["/F 0 Tf", undefined]]);
});

/** What each field is written with, and at which side it begins. Where it doesn't say it itself, its form does. */
const looksIn = (bytes: Uint8Array) =>
    reading(bytes, async ({ catalog }) => {
        const form = await dictIn(catalog, "AcroForm");
        const fields = await Promise.all((await listIn(form, "Fields")).map(dictOf));
        const looks = fields.map(async (field) => {
            const look = (await textAt(field, "DA")) ?? (await textAt(form, "DA"));
            return [look && textIn(look), (await numberIn(field, "Q")) ?? (await numberIn(form, "Q"))];
        });
        return Promise.all(looks);
    });

test("what a form says for all its fields goes along, also behind one that says nothing or something else", async () => {
    const formOf = (about: string, field = "") =>
        book(1, {
            catalog: `/AcroForm<</Fields[40 0 R]${about}>>`,
            page: () => "/Annots[40 0 R]",
            objects: { 40: `<</Type/Annot/Subtype/Widget/FT/Tx/T(Name)/V(Ada)/Rect[0 0 9 9]${field}>>` },
        });
    const files = {
        "C:\\1.pdf": formOf("", "/DA(/One 9 Tf)"),
        "C:\\2.pdf": formOf("/NeedAppearances true/DA(/Two 9 Tf)"),
        "C:\\3.pdf": formOf("/DA(/Three 9 Tf)/Q 2"),
        "C:\\4.pdf": formOf("/NeedAppearances false/DA(/Four 9 Tf)", "/DA(/Own 9 Tf)"),
    };
    const joined = await arranged(files, async () => {});
    assert.deepEqual(await looksIn(joined), [
        ["/One 9 Tf", undefined],
        ["/Two 9 Tf", undefined],
        ["/Three 9 Tf", 2],
        ["/Own 9 Tf", undefined],
    ]);
    // It tells the reader to draw what is filled in, as the file may only have the words of it.
    const { catalog } = await reading(joined, async (pdf) => pdf);
    assert.equal((await dictIn(catalog, "AcroForm"))?.get("NeedAppearances"), true);
});

test("a signature isn't taken over, and the person is told", async () => {
    const file = book(1, {
        catalog: "/AcroForm<</SigFlags 3/Fields[40 0 R]>>/Perms<</DocMDP 44 0 R>>",
        page: () => "/Annots[40 0 R]",
        objects: {
            40: "<</Type/Annot/Subtype/Widget/FT/Sig/T(Signed)/V 44 0 R/Rect[0 0 9 9]>>",
            44: "<</Type/Sig/Filter/Adobe.PPKLite/Contents<00>/ByteRange[0 1 2 3]>>",
        },
    });
    const glint = await desk({ files: { [A]: file } });
    const page = await glint.run("Arrange pages…", A);
    assert.ok(page.texts.includes("“A.pdf” is signed. A new file can't have the signature"));
    await page.press("Save");
    const saved = glint.bytes("C:\\A (arranged).pdf");
    assert.deepEqual(await fieldsIn(saved), ["Signed = undefined, 0"]);
    const flags = await reading(saved, async ({ catalog }) => (await dictIn(catalog, "AcroForm"))?.get("SigFlags"));
    assert.deepEqual([flags, textIn(saved).includes("ByteRange")], [undefined, false]);
});

test("each page keeps the number that it is called by", async () => {
    // They are i, ii, 3 and Back.
    const file = book(4, { catalog: "/PageLabels<</Nums[0<</S/r>>2<</S/D/St 3>>3<</P(Back)>>]>>" });
    const namesIn = (bytes: Uint8Array) =>
        reading(bytes, async (pdf) =>
            (await labelsOf(pdf))?.map(({ style, prefix, number }) => (style ? `${style}${number}` : textIn(prefix))),
        );
    assert.deepEqual(await namesIn(await arranged({ [A]: file }, (page) => page.order(3, 0, 1, 2))), [
        "Back",
        "r1",
        "r2",
        "D3",
    ]);
    assert.deepEqual(await namesIn(await arranged({ [A]: file, [B]: book(1) }, without(0))), [
        "r2",
        "D3",
        "Back",
        "D4",
    ]);
    assert.equal(await namesIn(await arranged({ [A]: book(2) }, without(0))), undefined);
});

test("layers stay, and those that were hidden stay hidden", async () => {
    const layered = (rest: string) =>
        book(1, {
            catalog: `/OCProperties<</OCGs[50 0 R 51 0 R]/D<</Order[50 0 R 51 0 R]${rest}>>>>`,
            page: () => "/Resources<</Properties<</L 50 0 R/M 51 0 R>>>>",
            objects: { 50: "<</Type/OCG/Name(Pipes)>>", 51: "<</Type/OCG/Name(Wires)>>" },
        });
    const joined = await arranged(
        { [A]: layered("/OFF[51 0 R]"), [B]: layered("/BaseState/OFF/ON[51 0 R]") },
        async () => {},
    );
    const [all, hidden] = await reading(joined, async ({ catalog }) => {
        const layers = await dictIn(catalog, "OCProperties");
        const names = async (dict: Dict | undefined, key: string) =>
            Promise.all(
                (await listIn(dict, key)).map(async (layer) => textIn((await textAt(await dictOf(layer), "Name"))!)),
            );
        return [await names(layers, "OCGs"), await names(await dictIn(layers, "D"), "OFF")];
    });
    assert.deepEqual(
        [all, hidden],
        [
            ["Pipes", "Wires", "Pipes", "Wires"],
            ["Wires", "Pipes"],
        ],
    );
});

test("attachments go along with a whole file, and not with some of its pages", async () => {
    const file = book(2, {
        catalog: "/Names<</EmbeddedFiles<</Names[(a.txt) 60 0 R]>>>>",
        objects: { 60: "<</Type/Filespec/F(a.txt)/EF<</F 61 0 R>>>>", 61: stream("what is attached") },
    });
    const joined = textIn(await arranged({ [A]: file, [B]: file }, async () => {}));
    assert.equal(joined.split("what is attached").length, 3);
    assert.ok(!textIn(await arranged({ [A]: file }, without(0))).includes("what is attached"));
});

test("a whole file keeps all else that its catalog has", async () => {
    const file = book(2, {
        catalog: "/Lang(de)/MarkInfo<</Marked true>>/StructTreeRoot 70 0 R/OpenAction[12 0 R/Fit]/Metadata 71 0 R",
        page: () => "/StructParents 0",
        objects: {
            70: "<</Type/StructTreeRoot/K 72 0 R>>",
            71: stream(CLAIMS, "/Type/Metadata/Subtype/XML"),
            72: "<</Type/StructElem/S/P/P 70 0 R/Pg 11 0 R/K 0>>",
        },
    });
    const about = async (bytes: Uint8Array) =>
        reading(bytes, async ({ catalog, pages }) => {
            const [opens = null] = await listIn(catalog, "OpenAction");
            const tree = await dictIn(await dictIn(catalog, "StructTreeRoot"), "K");
            return [
                await nameIn(tree, "Type"),
                await numberIn(await dictOfPage(pages[0]), "StructParents"),
                isRef(opens) && pages.findIndex(({ ref }) => ref.number === opens.number),
            ];
        });
    const saved = await arranged({ [A]: file }, (page) => page.order(1, 0));
    assert.deepEqual(await about(saved), ["StructElem", 0, 0]);
    // It is another file now, so it can't say any more that it was checked for the archive. All else it can.
    assert.ok(textIn(saved).includes("<dc:format>application/pdf</dc:format>"));
    assert.ok(!textIn(saved).includes("pdfaid:part"));
    assert.deepEqual(await about(await arranged({ [A]: file }, without(1))), [undefined, undefined, false]);
});

const CLAIMS = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/" xmlns:dc="http://purl.org/dc/elements/1.1/">
<pdfaid:part>2</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance><dc:format>application/pdf</dc:format>
</rdf:Description></rdf:RDF></x:xmpmeta>`;
