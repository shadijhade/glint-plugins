import assert from "node:assert/strict";
import { test } from "node:test";
import { fromBox, toBox } from "../boxes/box.ts";
import { addBox, type Entry, openEntry } from "../boxes/entries.ts";
import { BLOCK } from "../boxes/scan.ts";
import { type Order, select } from "../boxes/select.ts";
import { type Bytes, bytesOf, characters, joined } from "../bytes/bytes.ts";
import { box, desk, file, isQuick, mail, part, PICTURE, SENT, several } from "./making.ts";
import { BOX_BY_PYTHON } from "./others.ts";

/** The messages in a mailbox. */
async function read(data: string | Bytes): Promise<Entry[]> {
    const glint = await desk({ "C:/Inbox.mbox": data });
    const entries: Entry[] = [];
    await addBox(glint.item("C:/Inbox.mbox"), entries, () => Promise.resolve());
    return entries;
}

const subjectsIn = async (data: string | Bytes): Promise<string[]> => (await read(data)).map(({ subject }) => subject);

const textIn = async (entry: Entry): Promise<string | undefined> => (await openEntry(entry)).bodies[0].plain;

test("a mailbox of Python gives its messages, the last one first, and the text of each as it was", async () => {
    const [last, first, ...others] = await read(BOX_BY_PYTHON);
    assert.deepEqual([last.subject, first.subject, others], ["Message 2", "Message 1", []]);
    assert.equal(await textIn(first), "Hello\r\n\r\nFrom here on it is a text.\r\nFrom there, too.\r\n");
});

test("a list has what it needs to know of each message", async () => {
    const inside = several(
        "mixed",
        several("related", part("text/html", '<img src="cid:1">'), file("logo.gif", PICTURE, "image/gif", "1")),
        file("Offer.pdf", "%PDF"),
        part("message/rfc822", mail({}, several("mixed", part("text/plain", "Hi"), file("inner.txt", "x")))),
    );
    const text = box(mail({ "X-Gmail-Labels": "Inbox,=?UTF-8?Q?D=C3=A4cher?=" }, inside));
    const [{ subject, from, address, to, sent, files, pictures, labels, size }] = await read(text);
    assert.deepEqual(
        [subject, from, address, to, sent, labels],
        ["Offer for the roof", "Anna Berg", "anna@example.com", "Ben", SENT, "Inbox, Dächer"],
    );
    assert.deepEqual([files, pictures], [2, 1]);
    assert.ok(size > inside.length);
});

test("a line in a text that begins with “From ” begins no message", async () => {
    const texts = ["From here on it costs more", "a\r\n\r\nFrom Berlin\r\nto Paris", ">From the start\r\n\r\n>>From b"];
    const marked = texts.map((text) => mail({}, part("text/plain", text)));
    const entries = await read(box(...marked));
    assert.deepEqual(await Promise.all(entries.map(textIn)), [
        "From the start\r\n\r\n>From b\r\n",
        `${texts[1]}\r\n`,
        `${texts[0]}\r\n`,
    ]);
});

test("a message in the text of another one belongs to that, if the head says how long the text is", async () => {
    const inner = `From a@b.c Wed Dec 23 09:11:12 2026\r\n${mail({ Subject: "Inner" })}`;
    const text = `Look:\r\n\r\n${inner}`;
    const outer = (length: number) => mail({ "Content-Length": String(length) }, part("text/plain", text));
    const next = mail({ Subject: "Next" });
    assert.deepEqual(await subjectsIn(box(outer(text.length + 2), next)), ["Next", "Offer for the roof"]);
    // Some programs don't count the end of the last line.
    assert.deepEqual(await subjectsIn(box(outer(text.length), next)), ["Next", "Offer for the roof"]);
    assert.deepEqual(await subjectsIn(box(outer(text.length))), ["Offer for the roof"]);
    // Many programs write a wrong length. Then the lines count.
    assert.equal((await subjectsIn(box(outer(12_345), mail()))).length, 3);
    assert.equal((await subjectsIn(box(outer(20), mail()))).length, 3);
});

test("mailboxes are read whatever their lines end with, and without an empty line at the end", async () => {
    const text = box(mail({ Subject: "One" }), mail({ Subject: "Two" }));
    const unix = text.replaceAll("\r\n", "\n");
    for (const data of [text, unix, unix.trimEnd(), `${unix}\n\n`]) {
        assert.deepEqual(await subjectsIn(data), ["Two", "One"]);
    }
    assert.deepEqual(await subjectsIn(""), []);
    assert.deepEqual(await subjectsIn("Only a text\n\nFrom somebody\nwithout a head"), []);
});

test("messages that go over the ends of the blocks that are read are found as a whole", async () => {
    const large = mail(
        { Subject: "Large" },
        several("mixed", part("text/plain", "Hi"), file("a.bin", new Uint8Array(BLOCK))),
    );
    const head = bytesOf(box(large));
    const next = bytesOf(box(mail({ Subject: "Next" }, several("mixed", file("b.txt", "b")))));
    // The head of the next message lies over the end of the second block, wherever that is in it.
    for (const inside of [1, 5, 30, 200, next.length - 1]) {
        const gap = bytesOf(box(mail({ Subject: "Gap" }, part("text/plain", "x\r\n".repeat(BLOCK / 3)))));
        const all = joined([head, gap.subarray(0, 2 * BLOCK - head.length - inside - 4), bytesOf("\r\n\r\n"), next]);
        const entries = await read(all);
        const found = entries.map(({ subject, files }) => [subject, files]);
        assert.deepEqual(
            found,
            [
                ["Next", 1],
                ["Gap", 0],
                ["Large", 1],
            ],
            `${inside}`,
        );
        const { attachments } = await openEntry(entries[2]);
        assert.equal((await attachments[0].bytes()).length, BLOCK);
    }
});

test("a message to thousands of people opens also where its head goes over the end of a block", async () => {
    const To = Array.from({ length: 12_000 }, (_, at) => `p${at}@example.org`).join(",\r\n ");
    const large = box(mail({ To }));
    for (const inside of [100, 60_000]) {
        // The blocks are read from the end of the file, so the last one begins this far behind the start of the head.
        const rest = BLOCK + inside - large.length;
        const next = box(mail({}, part("text/plain", "x".repeat(rest)))).slice(0, rest);
        const [, entry] = await read(large + next);
        assert.equal(entry.sent, SENT);
        assert.equal(await textIn(entry), "Hello\r\n");
    }
});

test("messages that Thunderbird deleted, and still has in the file, are told apart", async () => {
    const messages = ["0009", "0001"].map((status) => mail({ "X-Mozilla-Status": status }));
    const entries = await read(box(...messages));
    assert.deepEqual(
        entries.map(({ labels }) => labels),
        ["", "Deleted"],
    );
});

test("a mailbox of Outlook Express, which has the same type, says what it is", async () => {
    const express = new Error("It is a mailbox of Outlook Express, which only that program can read");
    await assert.rejects(subjectsIn("JMF6\0\0\0\0"), express);
});

test("what goes into a mailbox comes out of it to the last byte", () => {
    const texts = [
        "Subject: a\r\n\r\nFrom b\r\n>From c\r\n\r\nFrom d",
        "Subject: a\n\ntext\n",
        "Subject: a\r\n\r\n",
        "From: a@b.c\n\n>>>From x\n",
    ];
    for (const text of texts) {
        const inside = characters(toBox(bytesOf(text), SENT));
        assert.match(inside, /^From MAILER-DAEMON Wed Dec 23 09:11:12 2026\r?\n/);
        assert.ok(inside.endsWith(text.includes("\r") ? "\r\n\r\n" : "\n\n"));
        assert.equal(inside.match(/^From /gm)?.length, 1);
        const end = text.endsWith("\n") ? "" : "\r\n";
        assert.equal(characters(fromBox(bytesOf(inside))), text + end);
    }
    assert.match(characters(toBox(bytesOf("a: b\n\n"), Date.UTC(2026, 0, 5))), / Mon Jan  5 00:00:00 2026\n/);
});

test("a list is in the order that somebody wants, and those without a date stand at its end", async () => {
    const dated = (subject: string, day: number | undefined, from: string, more = "") =>
        mail(
            { Subject: subject, From: from, Date: day ? `${day} Dec 2026 10:00:00 +0000` : "" },
            part("text/plain", more),
        );
    const text = box(
        dated("Offer 10", 3, "Berta <b@example.com>", "long".repeat(100)),
        dated("offer 9", undefined, "anna <a@example.com>"),
        dated("Älteres", 12, "Carl <c@example.com>", "long"),
    );
    const entries = await read(text);
    const ordered = (order: Order, words = "", most = 10) =>
        select(entries, words, order, most).rows.map(({ subject }) => subject);
    assert.deepEqual(ordered("newest"), ["Älteres", "Offer 10", "offer 9"]);
    assert.deepEqual(ordered("oldest"), ["Offer 10", "Älteres", "offer 9"]);
    assert.deepEqual(ordered("largest"), ["Offer 10", "Älteres", "offer 9"]);
    assert.deepEqual(ordered("sender"), ["offer 9", "Offer 10", "Älteres"]);
    assert.deepEqual(ordered("subject"), ["Älteres", "offer 9", "Offer 10"]);
    assert.deepEqual(ordered("newest", "offer example"), ["Offer 10", "offer 9"]);
    assert.equal(select(entries, "", "newest", 1).count, 3);
    assert.deepEqual(ordered("oldest", "", 1), ["Offer 10"]);
});

test("the first rows of a long list are the same as if all of it was sorted", () => {
    const numbers = Array.from({ length: 5_000 }, (_, at) => (at * 7_919) % 5_003);
    const entries = numbers.map((sent) => ({ sent, subject: "", from: "", to: "", address: "", labels: "" }) as Entry);
    const { rows, count } = select(entries, "", "newest", 100);
    assert.equal(count, 5_000);
    assert.deepEqual(
        rows.map(({ sent }) => sent),
        numbers.sort((one, other) => other - one).slice(0, 100),
    );
});

test("a mailbox that is made to take long is read as fast as any other", async () => {
    const starts = [
        "From x\n",
        "From x\na:\n",
        "--\n",
        "--a\nb:\n",
        "begin 644 a\n",
        "\n",
        ">From \n",
        "From a 1:11\nb: c\n",
    ];
    for (const start of starts) {
        await isQuick(start, () => subjectsIn(`From a\nSubject: b\n\n${start.repeat(1_000_000 / start.length)}`));
    }
    // The length of the text leads nowhere, in as many heads as there are.
    await isQuick("Content-Length", () => subjectsIn("From a\nContent-Length: 99999999\n\n".repeat(100_000)));
});
