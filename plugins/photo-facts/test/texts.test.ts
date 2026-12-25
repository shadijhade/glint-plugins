import assert from "node:assert/strict";
import { test } from "node:test";
import { integerBytes, joined, latin, toBytes, type Bytes } from "../photo/bytes.ts";
import { chunk, exifSegment, iptcSegment, jfif, jpegOf, pngOf, xmpSegment } from "./formats.ts";
import { cameraExif, exifOf, iptcOf, packed, raw, TAG, text, xmpOf, type Directory } from "./making.ts";
import { factsOf, PHOTO } from "./showing.ts";

/** What a photo says, but for what it says of its format and its size. */
async function wordsOf(bytes: Bytes, path = PHOTO) {
    const { Format, Pixels, Megapixels, ...words } = await factsOf(bytes, path);
    return words;
}

/** The same for a JPEG with this EXIF, or with this XMP. */
const wordsWith = (exif: Directory, isLittle = false) => wordsOf(jpegOf([exifSegment(exifOf(exif, { isLittle }))]));
const wordsInXmp = (xmp: string) => wordsOf(jpegOf([xmpSegment(xmp)]));

test("words are read as each program writes them", async () => {
    const wide = (words: string, isLittle: boolean) =>
        joined(Array.from(words, (letter) => integerBytes(letter.charCodeAt(0), 2, isLittle)));
    const commentOf = async (bytes: Bytes, isLittle = false) =>
        (await wordsWith({ [TAG.shot]: { [TAG.comment]: raw(bytes) } }, isLittle)).Comment;
    // In UTF-8, in the way of an old Windows, and in the entries that Windows has for its own.
    assert.equal((await wordsWith({ [TAG.author]: raw(new TextEncoder().encode("Zoë\0"), 2) })).Author, "Zoë");
    assert.equal((await wordsWith({ [TAG.author]: text("Zo\xeb") })).Author, "Zoë");
    // The last letter could be the first byte of one in UTF-8, and here it is one, as the text is cut there.
    assert.equal((await wordsWith({ [TAG.author]: text("Jos\xe9") })).Author, "José");
    const cut = new TextEncoder().encode("Zoë and José").subarray(0, -1);
    assert.equal((await wordsWith({ [TAG.author]: raw(cut, 2) })).Author, "Zoë and Jos");
    const ofWindows = (words: string) => raw(wide(`${words}\0`, true), 1);
    const windows = { 0x9c9b: ofWindows("Zoë!"), 0x9c9d: ofWindows("Ana"), 0x9c9f: ofWindows("Ships") };
    assert.deepEqual(await wordsWith(windows), { Title: "Zoë!", Subject: "Ships", Author: "Ana" });
    // A comment says in its first eight bytes how it is written, but not in which order its letters have their bytes.
    const [unicode, ascii] = [toBytes("UNICODE\0"), toBytes("ASCII\0\0\0")];
    for (const isLittle of [false, true]) {
        for (const isPlainLittle of [false, true]) {
            assert.equal(
                await commentOf(joined([unicode, wide("From the ferry", isPlainLittle)]), isLittle),
                "From the ferry",
            );
        }
        assert.equal(await commentOf(joined([unicode, wide("渡し船から", isLittle)]), isLittle), "渡し船から");
    }
    assert.equal(await commentOf(joined([ascii, toBytes("From the ferry")])), "From the ferry");
    assert.equal(await commentOf(joined([new Uint8Array(8), toBytes("From the ferry\0\0\0")])), "From the ferry");
    assert.equal(await commentOf(toBytes("From the ferry")), "From the ferry");
    assert.equal(await commentOf(joined([ascii, new Uint8Array(100)])), undefined);
});

test("what programs add in XMP is shown, too", async () => {
    const xmp = xmpOf(
        `<dc:title><rdf:Alt><rdf:li xml:lang="x-default">Cranes &amp; ships &#x2014; at &#54;</rdf:li></rdf:Alt></dc:title>
         <dc:subject><rdf:Bag><rdf:li>harbor</rdf:li><rdf:li>morning</rdf:li></rdf:Bag></dc:subject>
         <photoshop:SupplementalCategories><rdf:Bag><rdf:li>ports</rdf:li><rdf:li>news</rdf:li></rdf:Bag>
         </photoshop:SupplementalCategories>
         <!-- <dc:rights>nobody</dc:rights> -->
         <xmpMM:History><rdf:Seq>
           <rdf:li stEvt:action="converted" stEvt:softwareAgent='Lightroom'/>
           <rdf:li><rdf:Description stEvt:action="saved"/></rdf:li>
         </rdf:Seq></xmpMM:History>`,
        `xmp:Rating="4" photoshop:City="Hamburg" photoshop:Instructions="Crop it"`,
    );
    assert.deepEqual(await wordsInXmp(xmp), {
        City: "Hamburg",
        Title: "Cranes & ships — at 6",
        Keywords: "harbor, morning",
        Rating: "4 of 5 stars",
        "Supplemental categories": "ports, news",
        "History, action": "converted, saved",
        "History, software agent": "Lightroom",
        Instructions: "Crop it",
    });
});

test("properties that are parts of another one have its name, too", async () => {
    const parts =
        "<Iptc4xmpExt:City>Hamburg</Iptc4xmpExt:City> <Iptc4xmpExt:Sublocation>Pier 7</Iptc4xmpExt:Sublocation>";
    const xmp = `<Iptc4xmpExt:LocationShown><rdf:Bag><rdf:li rdf:parseType="Resource">${parts}</rdf:li></rdf:Bag>
        </Iptc4xmpExt:LocationShown><dc:rights>Ana</dc:rights>`;
    assert.deepEqual(await wordsInXmp(xmpOf(xmp)), {
        "Location shown, city": "Hamburg",
        "Location shown, sublocation": "Pier 7",
        Copyright: "Ana",
    });
});

test("names and texts in XMP can be in any script", async () => {
    // The last byte of an "à" and of a "你" is a space in the way of an old Windows.
    const own = `<my:schärfeGrad>9</my:schärfeGrad><my:撮影者> 你 </my:撮影者><my:là>Voilà</my:là>
        <my:USMRadius2>3</my:USMRadius2><my:>4</my:>`;
    const xmp = latin(new TextEncoder().encode(xmpOf(own, `my:città="Forlì, là"`)));
    assert.deepEqual(await wordsInXmp(xmp), {
        Città: "Forlì, là",
        "Schärfe grad": "9",
        撮影者: "你",
        Là: "Voilà",
        "USM radius 2": "3",
        "My:": "4",
    });
});

test("what only looks like a sign of XML stays as it is written", async () => {
    const { Title } = await wordsInXmp(xmpOf("<dc:title>Rock &constructor; roll &hearts; &amp; more</dc:title>"));
    assert.equal(Title, "Rock &constructor; roll &hearts; & more");
});

test("what XMP only repeats isn't shown twice", async () => {
    const repeated = `exif:ISOSpeedRatings="400" tiff:Model="D850" exif:GPSLatitude="53,32.75N" exif:GPSLongitude="9,57.97E"
        MicrosoftPhoto:Rating="75" xmlns:MicrosoftPhoto="http://ns.microsoft.com/photo/1.0/"`;
    // A photo that was put aside has a rating of -1, which is no star.
    const own = `xmp:Rating="-1" photoshop:Instructions="Crop it"`;
    const exif = exifSegment(exifOf(cameraExif()));
    const { Instructions, ...words } = await wordsOf(jpegOf([exif, xmpSegment(xmpOf("", `${repeated} ${own}`))]));
    assert.equal(Instructions, "Crop it");
    assert.deepEqual(words, await wordsOf(jpegOf([exif])));
});

test("XMP is understood when it has names of its own, and when an element has no end or no beginning", async () => {
    const older = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><r:RDF xmlns:r="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
        <r:Description xmlns:xap="http://ns.adobe.com/xap/1.0/" xmlns:d="http://purl.org/dc/elements/1.1/" xap:Rating="2">
        </d:creator><d:rights>Ana</r:Description></r:RDF></x:xmpmeta>`;
    assert.deepEqual(await wordsInXmp(older), { Rating: "2 of 5 stars", Copyright: "Ana" });
});

test("agencies' own words (IPTC) are shown when nothing newer says them", async () => {
    const iptc = iptcOf(
        [5, "Cranes"],
        [25, "harbor"],
        [25, "ships"],
        [80, "Zoë"],
        [90, "Hamburg"],
        [101, "Germany"],
        [55, "20260503"],
        [60, "071409+0200"],
    );
    const { Title, Keywords, Author, City, Country, Taken } = await wordsOf(jpegOf([jfif(), iptcSegment(iptc)]));
    assert.deepEqual(
        [Title, Keywords, Author, City, Country],
        ["Cranes", "harbor, ships", "Zoë", "Hamburg", "Germany"],
    );
    assert.equal(Taken, "May 3, 2026 7:14:09 AM");
    const newer = xmpOf("", `photoshop:City="Altona"`);
    assert.equal((await wordsOf(jpegOf([iptcSegment(iptc), xmpSegment(newer)]))).City, "Altona");
});

test("all else that agencies write is shown by its name in XMP, or by its number", async () => {
    const iptc = iptcOf(
        [0, "\0\x04"],
        [27, "Harbor"],
        [55, "20260503"],
        [60, "071409+0200"],
        [62, "20260509"],
        [63, "201500+0200"],
        [105, "At dawn"],
        [110, "Ana / Harbor News"],
        [231, "odd"],
    );
    const { "Parts that can't be read here": unread, ...words } = await wordsOf(jpegOf([iptcSegment(iptc)]));
    assert.deepEqual(words, {
        Taken: "May 3, 2026 7:14:09 AM",
        "Made digital": "May 9, 2026 8:15:00 PM",
        "Location name": "Harbor",
        Headline: "At dawn",
        Credit: "Ana / Harbor News",
        "IPTC 231": "odd",
    });
    const inXmp = xmpSegment(xmpOf("", `photoshop:Headline="At dawn in the harbor"`));
    assert.equal((await wordsOf(jpegOf([iptcSegment(iptc), inXmp]))).Headline, "At dawn in the harbor");
});

test("texts that few programs write into EXIF are shown, too", async () => {
    const shot = { 0xa438: text("Zoe"), 0xa43a: text("Darkroom 5"), 0xa43b: text("Brush 2") };
    const exif = { 0x010d: text("Scan 12"), [TAG.shot]: shot, 0xc68b: text("DSC_0001.NEF") };
    assert.deepEqual(await wordsWith(exif), {
        "Developed with": "Darkroom 5",
        "Edited with": "Brush 2",
        "Edited by": "Zoe",
        Document: "Scan 12",
        "Name of the raw file": "DSC_0001.NEF",
    });
});

test("the texts of a PNG are shown, also packed ones", async () => {
    const comment = await packed("From the ferry");
    const photo = pngOf(
        [
            chunk("tEXt", "Author\0Zo\xeb"),
            chunk("zTXt", "Comment\0\0", comment),
            chunk("tEXt", "Creation Time\0", "2026:05:03 07:14:09"),
        ],
        [
            chunk("iTXt", "Title\0\0\0de\0Titel\0", new TextEncoder().encode("Kräne")),
            chunk("iTXt", "Description\0\x01\0\0\0", await packed("At dawn")),
            chunk("iTXt", "Source\0\x01\0\0\0", comment.subarray(0, 5)),
        ],
    );
    const { Source = "", ...words } = await wordsOf(photo, "C:\\a.png");
    assert.deepEqual(words, {
        Taken: "May 3, 2026 7:14:09 AM",
        Title: "Kräne",
        Description: "At dawn",
        Author: "Zoë",
        Comment: "From the ferry",
    });
    // How far a text goes that breaks off is up to what unpacks it.
    assert.ok("From the ferry".startsWith(Source));
});

test("a very long text is cut", async () => {
    const { Description } = await wordsWith({ [TAG.description]: text("word ".repeat(1000)) });
    assert.equal(Description, `${"word ".repeat(60)}…`);
});
