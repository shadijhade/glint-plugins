import assert from "node:assert/strict";
import { test } from "node:test";
import { type Bytes, bytesOf, characters, fromCharacters, joined } from "../bytes/bytes.ts";
import type { Message } from "../mail/message.ts";
import { messageIn } from "../mail/open.ts";
import { inFull } from "../mail/people.ts";
import { attachedMessage, file, lines, mail, part, PICTURE, SENT, several } from "./making.ts";
import { ENCRYPTED_BY_NET, FILE_BY_NET, MAIL_BY_PYTHON, SIGNED_BY_NET } from "./others.ts";

const read = (text: string): Promise<Message> => messageIn(bytesOf(text));

/** The names of the files in a message, each with what is in it. */
const filesIn = ({ attachments }: Message): Promise<[string, string][]> =>
    Promise.all(
        attachments.map(async ({ name, bytes }): Promise<[string, string]> => [name, characters(await bytes())]),
    );

test("a message of Python is read with all that is in it", async () => {
    const message = await messageIn(MAIL_BY_PYTHON);
    assert.equal(
        message.subject,
        "Angebot für das Dach und noch viel mehr, was in eine Zeile nicht hineinpasst – 屋根",
    );
    assert.deepEqual(message.from.map(inFull), ["Jürgen Groß <j@example.com>"]);
    assert.deepEqual(message.to.map(inFull), ["Ben <ben@example.org>", "日本 太郎 <taro@example.jp>"]);
    assert.deepEqual(message.sent, { time: SENT, offset: 60 });
    const [{ plain, html }, ...others] = message.bodies;
    assert.equal(others.length, 0);
    assert.equal(plain?.trim(), "Hier ist das Angebot für das Dach. Grüße");
    assert.equal(html?.trim(), '<p>Hier ist <b>das Angebot</b>. <img src="cid:logo" width="120"></p>');
    const files = message.attachments.map(({ name, type, size, isInText }) => [name, type, size, isInText]);
    assert.deepEqual(files, [
        ["logo.png", "image/png", 12, true],
        ["Angebot für das Dach, neu und schöner.pdf", "application/pdf", 13, false],
        ["Inner.eml", "message/rfc822", 146, false],
    ]);
    const { subject, bodies } = await attachedMessage(message, 2);
    assert.deepEqual([subject, bodies[0].plain?.trim()], ["Inner", "Inner text"]);
});

test("a text that is there in two ways is one, and texts behind each other are several", async () => {
    const both = several("alternative", part("text/plain", "Plain"), part("text/html", "<b>Bold</b>"));
    const { bodies } = await read(mail({}, several("mixed", both, part("text/plain", "Below"))));
    assert.deepEqual(bodies, [{ plain: "Plain", html: "<b>Bold</b>" }, { plain: "Below" }]);
});

test("a boundary that never comes again, or that nobody wrote into the head, doesn't hide the parts", async () => {
    const parts = ["--one", "", "The text", "--one", "Content-Type: text/plain; name=a.txt", "", "The file"];
    for (const about of ["; boundary=one", ""]) {
        const { bodies, attachments } = await read(mail({}, part(`multipart/mixed${about}`, lines(...parts))));
        assert.deepEqual(bodies, [{ plain: "The text" }], about);
        assert.equal(characters(await attachments[0].bytes()), "The file", about);
    }
});

test("lines that only begin like the boundary, and what stands around the parts, belong to no part", async () => {
    const inside = lines("For old programs", "--one", "", "--one more", "--ones", "-- one", "--one--", "Behind it");
    const { bodies } = await read(mail({}, part('multipart/mixed; boundary="one"', inside)));
    assert.deepEqual(
        bodies.map(({ plain }) => plain),
        ["", "--ones\r\n-- one"],
    );
});

test("a message in parts without any of them is shown as the text that it is", async () => {
    const { bodies } = await read(mail({}, part("multipart/mixed; boundary=one", "Only this")));
    assert.deepEqual(bodies, [{ plain: "Only this" }]);
});

test("a message in a message has a name and can be opened", async () => {
    const inner = mail({ Subject: "=?utf-8?Q?Gr=C3=BC=C3=9Fe?=" }, file("a.txt", "deep"));
    const outer = await read(mail({}, several("mixed", part("message/rfc822", inner))));
    assert.equal(outer.attachments[0].name, "Grüße.eml");
    const message = await attachedMessage(outer);
    assert.equal(message.subject, "Grüße");
    assert.deepEqual(await filesIn(message), [["a.txt", "deep"]]);
});

test("the messages of a digest need no head that says what they are", async () => {
    const { attachments } = await read(mail({}, several("digest", lines("", mail({ Subject: "First" })))));
    assert.deepEqual(
        attachments.map(({ name, type }) => [name, type]),
        [["First.eml", "message/rfc822"]],
    );
});

test("a picture that the text shows is no attachment, and one that it doesn't show is", async () => {
    const html = part("text/html", '<img src="cid:logo%40x">');
    const parts = [
        file("logo.gif", PICTURE, "image/gif", "logo@x"),
        file("photo.gif", PICTURE, "image/gif", "photo@x"),
    ];
    const { attachments } = await read(mail({}, several("related", html, ...parts)));
    assert.deepEqual(
        attachments.map(({ name, isInText }) => [name, isInText]),
        [
            ["logo.gif", true],
            ["photo.gif", false],
        ],
    );
});

test("a file is what the sender made it, whatever way it was encoded", async () => {
    const content = "Grüße = 1.250 €\r\n";
    const files = several(
        "mixed",
        part("text/plain", "See below"),
        part("a/b; name=1", bytesOf(content).toBase64(), "Content-Transfer-Encoding: BASE64"),
        part(
            "a/b; name=2",
            "Gr=C3=BC=C3=9Fe =3D 1.2=\r\n50 =E2=82=AC\r\n",
            "Content-Transfer-Encoding: Quoted-Printable",
        ),
        part("a/b; name=3", content, "Content-Transfer-Encoding: 8bit"),
        part("a/b; name=4", "begin 644 a\r\n#4&1F\r\n`\r\nend\r\n", "Content-Transfer-Encoding: x-uuencode"),
    );
    const { attachments } = await read(mail({}, files));
    const contents = await Promise.all(attachments.map(async ({ bytes }) => new TextDecoder().decode(await bytes())));
    assert.deepEqual(contents, [content, content, content, "Pdf"]);
});

test("the size of a file is known without decoding it", async () => {
    const sizes = [0, 1, 2, 3, 56, 57, 58, 114, 1000];
    const parts = sizes.map((size) => file(`${size}`, new Uint8Array(size)));
    const { attachments } = await read(mail({}, several("mixed", ...parts)));
    assert.deepEqual(
        attachments.map(({ size }) => size),
        sizes,
    );
});

test("lines of a flowing text are joined, and files in uuencode are taken out of it", async () => {
    const flowed = part(
        "text/plain; format=flowed",
        lines("One line that ", "goes on.", "> Quoted ", "> text", "-- ", "Me"),
    );
    assert.equal((await read(mail({}, flowed))).bodies[0].plain, "One line that goes on.\n> Quoted text\n-- \nMe");
    const dropped = part("text/plain; format=Flowed; delsp=yes", lines("日 ", "本"));
    assert.equal((await read(mail({}, dropped))).bodies[0].plain, "日本");
    const packed = await read(mail({}, part("text/plain", lines("Hi", "begin 644 a.txt", "#4&1F", "`", "end"))));
    assert.equal(packed.bodies[0].plain, "Hi");
    assert.deepEqual(await filesIn(packed), [["a.txt", "Pdf"]]);
});

test("a message is read whatever its lines end with", async () => {
    const text = mail({}, several("mixed", part("text/plain", "One\r\nTwo"), file("a.txt", "Three")));
    for (const end of ["\n", "\r"]) {
        const message = await read(text.replaceAll("\r\n", end));
        assert.equal(message.bodies[0].plain, "One\nTwo");
        assert.deepEqual(await filesIn(message), [["a.txt", "Three"]]);
    }
});

test("what programs write around a message isn't a part of it", async () => {
    const text = mail({}, part("text/plain", "Hello"));
    const about = '<?xml version="1.0"?><plist><dict/></plist>';
    const frames = [
        `${bytesOf(text).length}      \n${text}${about}`,
        `From anna@example.com Wed Dec 23 09:11:12 2026\n${text}`,
        `\ufeff${text}`,
    ];
    for (const frame of frames) {
        const { subject, bodies } = await read(frame);
        assert.deepEqual([subject, bodies[0].plain], ["Offer for the roof", "Hello"]);
    }
});

test("what S/MIME signed can be read, and what it encrypted is said to be that", async () => {
    const signed = await messageIn(SIGNED_BY_NET, "smime.p7m");
    assert.deepEqual([signed.seal, signed.bodies], ["signed", [{ plain: "The roof costs 1.250 €.\r\n" }]]);
    const encrypted = await messageIn(ENCRYPTED_BY_NET, "smime.p7m");
    assert.deepEqual([encrypted.seal, encrypted.bodies], ["encrypted", []]);
    const inMail = await read(mail({}, file("smime.p7m", SIGNED_BY_NET, "application/pkcs7-mime")));
    assert.deepEqual(
        [inMail.seal, inMail.subject, inMail.bodies],
        ["signed", "Offer for the roof", [{ plain: "The roof costs 1.250 €.\r\n" }]],
    );
});

test("a file with a signature around it is taken out of that", async () => {
    const text = `-----BEGIN PKCS7-----\n${FILE_BY_NET.toBase64()}\n-----END PKCS7-----\n`;
    for (const bytes of [FILE_BY_NET, bytesOf(text)]) {
        const message = await messageIn(bytes, "Invoice.pdf.p7m");
        assert.equal(message.seal, "signed");
        assert.deepEqual(await filesIn(message), [["Invoice.pdf", "%PDF-1.4 roof"]]);
    }
});

test("messages of PGP are said to be signed or encrypted", async () => {
    const armored = (kind: string) => part("text/plain", `-----BEGIN PGP ${kind}-----\r\n\r\nabc`);
    assert.equal((await read(mail({}, armored("SIGNED MESSAGE")))).seal, "signed");
    assert.equal((await read(mail({}, armored("MESSAGE")))).seal, "encrypted");
    const version = part("application/pgp-encrypted", "Version: 1");
    const encrypted = await read(mail({}, several("encrypted", version, file("msg.asc", "abc"))));
    assert.deepEqual([encrypted.seal, await filesIn(encrypted)], ["encrypted", [["msg.asc", "abc"]]]);
    const signature = file("signature.asc", "abc", "application/pgp-signature");
    const signed = await read(mail({}, several("signed", part("text/plain", "Hello"), signature)));
    assert.deepEqual([signed.seal, signed.bodies, signed.attachments], ["signed", [{ plain: "Hello" }], []]);
});

test("a text is read in its charset, and without one as what it can be", async () => {
    const bodyOf = async (type: string, body: Bytes) => {
        const { bodies } = await messageIn(joined([bytesOf(mail({}, part(type, ""))), body]));
        return bodies[0].plain ?? bodies[0].html;
    };
    const old = fromCharacters("Gr\xfc\xdfe");
    assert.equal(await bodyOf("text/plain; charset=iso-8859-1", old), "Grüße");
    assert.equal(await bodyOf("text/plain", old), "Grüße");
    assert.equal(await bodyOf("text/plain; charset=us-ascii", bytesOf("Grüße")), "Grüße");
    const page = fromCharacters('<meta http-equiv="Content-Type" content="text/html; charset=windows-1251">\xcf\xf0');
    assert.match((await bodyOf("text/html", page)) ?? "", /Пр$/);
});

test("boxes in boxes and seals around seals end somewhere", async () => {
    let text = "Hello";
    for (let depth = 0; depth < 2_000; depth += 1) {
        text = `Content-Type: multipart/mixed; boundary=${depth}\n\n--${depth}\n${text}`;
    }
    assert.equal((await read(`Subject: Deep\n${text}`)).subject, "Deep");
    // A sequence of a name and what is signed, as RFC 5652 has it.
    const element = (tag: number, ...parts: readonly Bytes[]): Bytes => {
        const inside = joined(parts);
        const size = [24, 16, 8, 0].map((shift) => (inside.length >> shift) & 0xff);
        return joined([Uint8Array.of(tag, 0x84, ...size), inside]);
    };
    const name = Uint8Array.of(6, 9, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x07, 0x02);
    let sealed: Bytes = bytesOf("Content-Type: text/plain\n\nHello");
    for (let depth = 0; depth < 2_000; depth += 1) {
        const content = element(0x30, name, element(0xa0, element(4, sealed)));
        const signed = element(0x30, name, element(0xa0, element(0x30, element(2), element(0x31), content)));
        sealed = joined([bytesOf("Content-Type: application/pkcs7-mime\n\n"), signed]);
    }
    assert.equal((await messageIn(sealed)).seal, "signed");
});

test("a file that is no message says so", async () => {
    for (const text of ["", "Just a text\nin two lines", "\0\0\0\0"]) {
        await assert.rejects(read(text), new Error("There is no message in it"));
    }
});
