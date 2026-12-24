import assert from "node:assert/strict";
import { test } from "node:test";
import { type Bytes, bytesOf, characters, fromCharacters, joined } from "../bytes/bytes.ts";
import type { Message } from "../mail/message.ts";
import { messageIn } from "../mail/open.ts";
import { inFull } from "../mail/people.ts";
import { unpackRtf } from "../outlook/packed.ts";
import { readRtf } from "../outlook/rtf.ts";
import { attachedMessage, desk, file, isQuick, mail, part, SENT, several } from "./making.ts";
import { compound, message, packedProperties, type Property, unpackedRtf, winmail } from "./making-outlook.ts";

const fromHex = (hex: string) => Uint8Array.fromHex(hex.replaceAll(" ", ""));

const PAGE = [0x9007, Uint8Array.of(0xe4, 4, 0, 0, 0, 0, 0, 0)] as const;

test("packed RTF is unpacked, as in both examples of Microsoft's specification", () => {
    const examples = [
        [
            "2d000000 2b000000 4c5a4675 f1c5c7a7 03000a00 72637067 31323542 320af320 68656c09 00206277 05b06c64 7d0a800f a0",
            "{\\rtf1\\ansi\\ansicpg1252\\pard hello world}\r\n",
        ],
        ["1a000000 1c000000 4c5a4675 e2d44b51 41000420 5758595a 0d6e7d01 0eb0", "{\\rtf1 WXYZWXYZWXYZWXYZWXYZ}"],
    ];
    const textIn = (packed: Bytes) => characters(unpackRtf(packed) ?? new Uint8Array());
    for (const [packed, text] of examples) assert.equal(textIn(fromHex(packed)), text);
    assert.equal(textIn(unpackedRtf("{\\rtf1 a}")), "{\\rtf1 a}");
    assert.equal(unpackRtf(bytesOf("something else that is long enough")), undefined);
});

test("the HTML that Outlook hides in RTF comes out as it was", () => {
    const rtf = [
        "{\\rtf1\\ansi\\ansicpg1252\\fromhtml1 \\deff0{\\fonttbl{\\f0\\fswiss Arial;}{\\f1\\fmodern\\fcharset204 Courier;}}",
        "{\\*\\generator Somebody;}{\\*\\htmltag64 <p class=\"a\">}\\htmlrtf {\\b\\htmlrtf0 Gr\\'fc\\'dfe \\{1\\} ",
        "{\\*\\htmltag84 <b>}\\u8364 ?\\u-10179 ?\\u-9216 ?{\\*\\htmltag92 </b>}\\htmlrtf }\\htmlrtf0",
        "{\\f1 \\'cf\\'f0}\\par{\\*\\htmltag72 </p>}{\\*\\mhtmltag <x>}}",
    ].join("\r\n");
    assert.deepEqual(readRtf(fromCharacters(rtf)), {
        html: '<p class="a">Grüße {1} <b>€🐀</b>Пр\n</p>',
    });
});

test("of all other RTF the text is taken, without its fonts, its pictures and its notes", () => {
    const rtf =
        "{\\rtf1\\ansi{\\fonttbl{\\f0 Arial;}}{\\colortbl;\\red0;}{\\*\\x y}{\\pict 89504e47}{\\pict\\bin5 }}}}} }" +
        "\\pard One\\tab two\\par\\uc2 \\u8211 xx \\bullet  three\\line\\ldblquote four\\rdblquote {\\header x}}";
    assert.deepEqual(readRtf(fromCharacters(rtf)), { plain: "One\ttwo\n– • three\n“four”" });
});

test("a message that Outlook saved only with rich text shows that", async () => {
    const rich: Property = [0x10090102, unpackedRtf("{\\rtf1 Only {\\b rich}}")];
    const only = await messageIn(compound(message([rich])));
    assert.deepEqual(only.bodies, [{ html: undefined, plain: "Only rich" }]);
    const both = await messageIn(compound(message([rich, [0x1000001f, "Plain"]])));
    assert.deepEqual(both.bodies, [{ html: undefined, plain: "Plain" }]);
});

const WINMAIL = winmail(
    PAGE,
    [0x8004, fromCharacters("Gr\xfc\xdfe\0")],
    [
        0x9003,
        packedProperties([
            [0x0c1a001f, "Anna"],
            [0x5d01001f, "anna@example.com"],
            [0x00390040, SENT],
            [0x10090102, unpackedRtf("{\\rtf1 The text}")],
        ]),
    ],
    [0x9002, new Uint8Array(14)],
    [0x8010, bytesOf("OFFER~1.PDF\0")],
    [0x800f, bytesOf("%PDF")],
    [0x9005, packedProperties([[0x3707001f, "Offer für das Dach.pdf"]])],
    [0x9002, new Uint8Array(14)],
    [0x8010, bytesOf("second.txt\0")],
    [0x800f, bytesOf("two")],
);

const filesOf = ({ attachments }: Message) =>
    Promise.all(attachments.map(async ({ name, bytes }) => [name, characters(await bytes())]));

test("a winmail.dat is unpacked, so that its files are there with their long names", async () => {
    await desk();
    const found = await messageIn(WINMAIL);
    assert.deepEqual([found.subject, found.from.map(inFull)], ["Grüße", ["Anna <anna@example.com>"]]);
    assert.deepEqual([found.sent?.time, found.bodies[0].plain], [SENT, "The text"]);
    assert.deepEqual(await filesOf(found), [
        ["Offer für das Dach.pdf", "%PDF"],
        ["second.txt", "two"],
    ]);
});

test("a mail with a winmail.dat in it shows what is in that and not the file", async () => {
    await desk();
    const read = (text: string, packed: Bytes) => {
        const parts = [part("text/plain", text), file("winmail.dat", packed, "application/ms-tnef")];
        return messageIn(bytesOf(mail({}, several("mixed", ...parts))));
    };
    const found = await read("Hello", WINMAIL);
    assert.equal(found.subject, "Offer for the roof");
    assert.deepEqual(found.bodies, [{ plain: "Hello" }]);
    assert.deepEqual(
        (await filesOf(found)).map(([name]) => name),
        ["Offer für das Dach.pdf", "second.txt"],
    );
    assert.equal((await read(" ", WINMAIL)).bodies[0].plain, "The text");
    const withLook = winmail([0x9003, packedProperties([[0x10130102, bytesOf("<b>Hello</b>")]])]);
    assert.equal((await read("Hello", withLook)).bodies[0].html, "<b>Hello</b>");
});

test("a winmail.dat in a winmail.dat is a message that can be opened", async () => {
    await desk();
    // The name of the interface that it has stands before it.
    const packed = joined([new Uint8Array(16), WINMAIL]);
    const outer = winmail(
        [0x9002, new Uint8Array(14)],
        [
            0x9005,
            packedProperties([
                [0x3001001f, "Forwarded"],
                [0x3701000d, packed],
            ]),
        ],
    );
    const message = await messageIn(outer);
    assert.equal(message.attachments[0].name, "Forwarded.eml");
    assert.equal((await attachedMessage(message)).subject, "Grüße");
});

test("RTF that is made to take long takes no longer than any other", async () => {
    for (const piece of ["{", "}", "{\\f1 a", "\\'e4", "\\u1 ", "{\\*\\htmltag <p>}", "\\bin9999999999 ", "\\"]) {
        const text = fromCharacters(`{\\rtf1\\fromhtml1 ${piece.repeat(1_000_000 / piece.length)}`);
        await isQuick(piece, () => readRtf(text));
    }
});
