import assert from "node:assert/strict";
import { test } from "node:test";
import { type Bytes, bytesOf, characters } from "../bytes/bytes.ts";
import { asPage, asText } from "../mail/export.ts";
import { NO_HEAD } from "../mail/head.ts";
import type { Attachment, Message } from "../mail/message.ts";
import { messageIn } from "../mail/open.ts";
import { writeMessage } from "../mail/write.ts";
import { attachedMessage, desk, file, lines, mail, part, PICTURE, SENT, several } from "./making.ts";
import { ENCRYPTED_BY_NET } from "./others.ts";

const attached = (name: string, data: Bytes | string, about: Partial<Attachment> = {}): Attachment => {
    const bytes = typeof data === "string" ? bytesOf(data) : data;
    return {
        name,
        type: "application/octet-stream",
        size: bytes.length,
        sources: [],
        isInText: false,
        bytes: () => Promise.resolve(bytes),
        ...about,
    };
};

/** A message without a head of its own, as Outlook has it. */
const MESSAGE: Message = {
    subject: "Angebot für das Dach, und noch viel mehr, was in eine Zeile nicht hineinpasst: 屋根 🏠",
    from: [{ name: 'Jürgen "Jo" Groß', address: "j@example.com" }],
    sender: { name: "Office", address: "office@example.com" },
    replyTo: [{ name: "", address: "answers@example.com" }],
    to: [
        { name: 'Berg, Anna "A"', address: "anna@example.com" },
        { name: "Per Lind", address: "" },
    ],
    cc: [{ name: "日本 太郎", address: "taro@example.jp" }],
    bcc: [{ name: "", address: "jörg@example.com" }],
    sent: { time: SENT, offset: -210 },
    bodies: [{ plain: "Grüße\r\n.\r\nFrom here on", html: '<p>Grüße <img src="cid:logo@x"></p>' }],
    attachments: [
        attached("logo.gif", PICTURE, { type: "image/gif", sources: ["cid:logo@x"], isInText: true }),
        attached('Offer "24.12" \\ final.pdf', "%PDF", { type: "application/pdf" }),
        attached(`${"Ein langer Name für eine Datei 🏠, ".repeat(4)}(neu)*.pdf`, new Uint8Array(1000)),
        attached("Empty.txt", "", { type: "text/plain" }),
    ],
    head: NO_HEAD,
};

test("a message that is written has all that it had, and each of its files to the last byte", async () => {
    const again = await messageIn(await writeMessage(MESSAGE));
    for (const key of ["subject", "from", "sender", "replyTo", "to", "cc", "bcc", "sent", "bodies"] as const) {
        assert.deepEqual(again[key], MESSAGE[key], key);
    }
    for (const [at, one] of MESSAGE.attachments.entries()) {
        const { name, type, size, sources, isInText, bytes } = again.attachments[at];
        assert.deepEqual(
            [name, type, size, sources, isInText],
            [one.name, one.type, one.size, one.sources, one.isInText],
        );
        assert.deepEqual(await bytes(), await one.bytes());
    }
});

test("the head is plain and in short lines, as each server on the way needs it", async () => {
    const plain = { ...MESSAGE, bcc: [] };
    const [head] = characters(await writeMessage(plain)).split("\r\n\r\n");
    for (const line of head.split("\r\n")) assert.match(line, /^[ -~]{1,78}$/);
});

test("nothing that somebody wrote begins a field of its own", async () => {
    const evil = "x\r\nBcc: spy@example.com\r\n\r\nText";
    const people = [{ name: evil, address: `a@b.c${evil}` }];
    const files = [attached(evil, "x", { type: `a/b${evil}`, sources: [`cid:${evil}`] })];
    const message = { ...MESSAGE, subject: evil, from: people, to: people, cc: [], bcc: [], attachments: files };
    const again = await messageIn(await writeMessage(message));
    assert.deepEqual(again.bcc, []);
    assert.equal(again.attachments.length, 1);
    assert.equal(again.bodies[0].plain, MESSAGE.bodies[0].plain);
});

test("lines that are too long for a mail, and signs that it can't have, go through it unharmed", async () => {
    for (const plain of ["a".repeat(5_000), "屋".repeat(400), "a\0b"]) {
        const written = await writeMessage({ ...MESSAGE, bodies: [{ plain }] });
        assert.equal((await messageIn(written)).bodies[0].plain, plain);
        assert.ok(
            characters(written)
                .split("\r\n")
                .every(({ length }) => length <= 998),
        );
    }
});

test("the head that a message came with is kept, but not what it says about the parts", async () => {
    const received = `from a.example.com by b.example.org with SMTP id 1234567890${" and more".repeat(20)}; Wed, 23 Dec 2026`;
    const text = mail({ Received: received, "X-Own": "1", "Content-Language": "de" }, part("text/plain", "Hello"));
    const again = await messageIn(await writeMessage(await messageIn(bytesOf(text))));
    assert.deepEqual(
        again.head.fields.map(({ name }) => name),
        [
            "From",
            "To",
            "Date",
            "Subject",
            "Received",
            "X-Own",
            "MIME-Version",
            "Content-Type",
            "Content-Transfer-Encoding",
        ],
    );
    assert.equal(again.head.fields[4].value, received);
});

test("a message in a message stays as it is", async () => {
    const inner = mail({ Subject: "Inner" }, several("mixed", part("text/plain", "Hello"), file("a.txt", "deep")));
    const outer = await messageIn(bytesOf(mail({}, several("mixed", part("message/rfc822", inner)))));
    // It stands in itself, so that both of them have the same head and the same borders between their parts.
    const bytes = await writeMessage(outer);
    const again = { ...outer.attachments[0], bytes: async () => bytes };
    const written = await messageIn(await writeMessage({ ...outer, attachments: [again] }));
    assert.equal(written.attachments.length, 1);
    const { subject, attachments } = await attachedMessage(await attachedMessage(written));
    assert.deepEqual([subject, characters(await attachments[0].bytes())], ["Inner", "deep"]);
});

test("what is encrypted or signed is written as it came, as nobody could read it otherwise", async () => {
    const seal = file("smime.p7m", ENCRYPTED_BY_NET, "application/pkcs7-mime");
    const message = { ...MESSAGE, seal: "encrypted", sealed: bytesOf(seal), bodies: [], attachments: [] } as const;
    const written = characters(await writeMessage(message));
    assert.ok(written.endsWith(`\r\nMIME-Version: 1.0\r\n${seal}`));
    assert.equal((await messageIn(bytesOf(written))).seal, "encrypted");
});

test("a file that can't be read is left out, and its name is told", async () => {
    const broken = attached("Broken.pdf", "", { bytes: () => Promise.reject(new Error("It is damaged")) });
    const missed: string[] = [];
    const written = await writeMessage({ ...MESSAGE, attachments: [broken, MESSAGE.attachments[1]] }, ({ name }) => {
        missed.push(name);
    });
    assert.deepEqual(missed, ["Broken.pdf"]);
    assert.equal((await messageIn(written)).attachments.length, 1);
});

test("as a text, a message has its facts above it and its lines end as Windows has them", async () => {
    await desk();
    const text = asText({ ...MESSAGE, bodies: [{ html: "<p>One<br>Two</p>" }, { plain: "Three\nFour" }] });
    assert.equal(
        text.replace(/^Sent: .*$/m, "Sent: …"),
        lines(
            `Subject: ${MESSAGE.subject}`,
            'From: Jürgen "Jo" Groß <j@example.com>',
            'To: Berg, Anna "A" <anna@example.com>, Per Lind',
            "Copies: 日本 太郎 <taro@example.jp>",
            "Hidden copies: jörg@example.com",
            "Sent: …",
            `Attached: Offer 24.12 - final.pdf, ${"Ein langer Name für eine Datei 🏠, ".repeat(4).slice(0, 120).trimEnd()}.pdf, Empty.txt`,
            "",
            "One",
            "Two",
            "",
            "Three",
            "Four",
        ),
    );
});

test("as a page, a message stands by itself, whatever it has in it", async () => {
    await desk();
    const html = '<script>x()</script><img src="CID:logo%40x"><img src="https://a.b/c.png"></div></main><b>End';
    const page = await asPage({ ...MESSAGE, subject: "</title><script>", bodies: [{ html }, { plain: "<b>\n" }] });
    assert.match(page, /<title>&#60;\/title&#62;&#60;script&#62;<\/title>/);
    assert.match(page, /default-src 'none'; img-src data:/);
    assert.ok(page.includes(`<div><img src="data:image/gif;base64,${PICTURE.toBase64()}"><img><b>End</b></div>`));
    assert.ok(page.includes('<div class="plain" dir="auto">&#60;b&#62;\n</div>'));
    assert.doesNotMatch(page, /https?:|<script/);
});

test("the facts of an appointment stand above its text, however it is written", async () => {
    await desk();
    const message: Message = { ...MESSAGE, facts: [["Place", "Room 5"]], bodies: [{ html: "<p>Agenda" }] };
    assert.match(asText(message), /\r\n\r\nPlace: Room 5\r\n\r\nAgenda$/);
    assert.match(
        await asPage(message),
        /<div class="plain" dir="auto">Place: Room 5<\/div>\n<div><p>Agenda<\/p><\/div>/,
    );
    const { bodies } = await messageIn(await writeMessage(message));
    assert.deepEqual(bodies, [{ plain: "Place: Room 5" }, { html: "<p>Agenda" }]);
});
