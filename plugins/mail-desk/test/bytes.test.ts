import assert from "node:assert/strict";
import { test } from "node:test";
import { bytesOf, characters, fromCharacters } from "../bytes/bytes.ts";
import { textIn, textInPage, webPageIn } from "../bytes/charsets.ts";
import {
    base64Lines,
    fromBase64,
    fromDataAddress,
    fromPercents,
    fromQuotedPrintable,
    takeUuencoded,
} from "../bytes/encodings.ts";
import { endingOf, fileName, visible } from "../bytes/names.ts";
import { lines } from "./making.ts";

const utf8 = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

test("base64 is read with whatever stands in it that doesn't belong there", () => {
    assert.equal(utf8(fromBase64("SGVs\r\n bG8*gd2 9ybGQ")), "Hello world");
    assert.equal(utf8(fromBase64("SGVsbG8=\r\nIHdvcmxk\r\nIQ==")), "Hello world!");
    assert.equal(utf8(fromBase64("SGVsbG8")), "Hello");
    assert.equal(fromBase64("====\r\n").length, 0);
});

test("base64 is written in lines of 76 signs, and read back it is the same", () => {
    const bytes = Uint8Array.from({ length: 500_000 }, (_, at) => (at * at) >> 3);
    const text = Array.from(base64Lines(bytes), characters).join("");
    const written = text.split("\r\n");
    assert.equal(written.pop(), "");
    assert.ok(written.slice(0, -1).every(({ length }) => length === 76));
    assert.deepEqual(fromBase64(text), bytes);
});

test("quoted-printable joins the lines that a sender broke, and leaves broken signs as they are", () => {
    const read = (text: string) => utf8(fromQuotedPrintable(bytesOf(text)));
    assert.equal(read("a=3D=c3=A9 =\r\nb=  \r\nc=\nd"), "a=é bcd");
    assert.equal(read("50 =zz 1=2 =C3"), "50 =zz 1=2 \ufffd");
    assert.equal(read("the end="), "the end");
    assert.equal(read("a_b"), "a_b");
    assert.equal(utf8(fromQuotedPrintable(bytesOf("a_b=5F"), { isWord: true })), "a b_");
});

test("a file in uuencode is taken out of the text around it", () => {
    // By `binascii.b2a_uu` of Python 3.13, 45 bytes at a time.
    const packed = [
        "M5&AE(')O;V8@8V]S=',@,2XR-3`@XH*L+\"!A;F0@=&AA=\"!I<R!A;&P@;V8@",
        'M:70N"E1H92!R;V]F(&-O<W1S(#$N,C4P(.*"K"P@86YD(\'1H870@:7,@86QL',
        "((&]F(&ET+@H ",
    ];
    const { text, files } = takeUuencoded(lines("Hi", "begin 644 The roof.txt", ...packed, "`", "end", "Bye"));
    assert.equal(text, "Hi\nBye");
    assert.deepEqual(
        files.map(({ name, bytes }) => [name, utf8(bytes)]),
        [["The roof.txt", "The roof costs 1.250 €, and that is all of it.\n".repeat(2)]],
    );
});

test("a text that only begins like uuencode stays a text", () => {
    for (const text of ["begin 644 the work\nand go on", "begin 644 a.txt\n#0V%T", "begin with this"]) {
        assert.deepEqual(takeUuencoded(text), { text, files: [] });
    }
});

test("texts are read in the charsets that mail names, by whatever name", () => {
    const russian = fromCharacters("\xcf\xf0\xe8\xe2\xe5\xf2");
    for (const name of ["windows-1251", "CP1251", "cp-1251", " Windows-1251 "]) {
        assert.equal(textIn(russian, name), "Привет", name);
    }
    assert.equal(textInPage(russian, 1251), "Привет");
    assert.equal(textInPage(fromCharacters("\xa3"), 28_592), "Ł");
    assert.equal(textIn(fromCharacters("Gr\x94\xe1e \xab"), "ibm850"), "Größe ½");
    assert.equal(textIn(fromCharacters("\x82\xe7\xf8"), "cp437"), "éτ°");
    assert.equal(textIn(bytesOf("+BB8EQAQ4BDIENQRC-, K+APY-ln +IKw +- 1 +1"), "utf-7"), "Привет, Köln € + 1 +1");
});

test("a text without a charset, or with one that nobody knows, is read as what it can be", () => {
    for (const name of ["", "us-ascii", "x-unknown", "constructor", "klingon"]) {
        assert.equal(textIn(bytesOf("Grüße"), name), "Grüße", name);
        assert.equal(textIn(fromCharacters("Gr\xfc\xdfe \x80"), name), "Grüße €", name);
    }
});

test("a page names its charset itself when the mail doesn't", () => {
    const page = fromCharacters('<html><head><meta charset="koi8-r"></head>\xf2\xef');
    assert.match(webPageIn(page), /РО$/);
    assert.match(webPageIn(page, "windows-1251"), /тп$/);
});

test("addresses that are files themselves give what is in them", () => {
    assert.equal(utf8(fromPercents("100%25 Caf%C3%A9 %zz")), "100% Café %zz");
    assert.equal(utf8(fromDataAddress("data:text/plain;base64,SGVs%62G8%3D")), "Hello");
    assert.equal(utf8(fromDataAddress("data:,a%2Cb,c")), "a,b,c");
});

test("the name of a file is one that Windows takes, and never leads into another folder", () => {
    const names = [
        ["..\\..\\Windows\\a.txt", "..-..-Windows-a.txt"],
        ["/etc/passwd", "-etc-passwd"],
        ["C:\\a.txt", "C-a.txt"],
        ['Offer: "new" <1>?*.pdf', "Offer new 1.pdf"],
        ["  two \t spaces.txt. . ", "two spaces.txt"],
        ["con.txt", "_con.txt"],
        ["COM1", "_COM1"],
        ["console.txt", "console.txt"],
        [".pdf", ".pdf"],
        ["..", "Attachment"],
        ["", "Attachment"],
        ["\u200b\0", "Attachment"],
    ];
    for (const [text, name] of names) assert.equal(fileName(text, "Attachment"), name, text);
});

test("a name that hides its type shows it", () => {
    assert.equal(fileName("invoice\u202efdp.exe", ""), "invoicefdp.exe");
    assert.equal(visible("invoice\u202efdp.exe\x07"), "invoice[U+202E]fdp.exe[U+0007]");
    assert.equal(visible("\u202bab\u202c\r\n\tc\t"), "ab c");
});

test("a long name keeps its type, and no half of an emoji", () => {
    assert.equal(fileName(`${"x".repeat(300)}.pdf`, ""), `${"x".repeat(120)}.pdf`);
    assert.equal(fileName(`${"x".repeat(119)}😀.pdf`, ""), `${"x".repeat(119)}.pdf`);
    assert.equal(fileName("\ud83d.pdf", ""), "\ufffd.pdf");
});

test("a file without a name gets the type that Windows opens it by", () => {
    const endings = ["image/png", "image/jpeg", "message/rfc822", "text/html", "application/x-unknown"].map(endingOf);
    assert.deepEqual(endings, ["png", "jpg", "eml", "html", "bin"]);
});

test("a text has a character for each byte", () => {
    const bytes = Uint8Array.from({ length: 20_000 }, (_, at) => at);
    assert.deepEqual(fromCharacters(characters(bytes)), bytes);
});
