import assert from "node:assert/strict";
import { test } from "node:test";
import { bytesOf, fromCharacters, joined } from "../bytes/bytes.ts";
import { momentIn } from "../mail/dates.ts";
import { decoded } from "../mail/encoded.ts";
import { described, headIn, valueOf } from "../mail/head.ts";
import { inFull, peopleIn } from "../mail/people.ts";
import { lines } from "./making.ts";

test("encoded words are read in both of their ways, and in any charset", () => {
    assert.equal(decoded("=?utf-8?Q?Caf=C3=A9_au_lait=3F?="), "Café au lait?");
    assert.equal(decoded("Re: =?ISO-2022-JP?B?GyRCRnxLXDhsGyhC?= (2)"), "Re: 日本語 (2)");
    assert.equal(decoded("=?windows-1251?b?z/Do4uXy?="), "Привет");
    assert.equal(decoded("=?utf-8*en?q?hello?="), "hello");
});

test("a character that is cut in two between two encoded words is one again", () => {
    assert.equal(decoded("=?utf-8?Q?Gr=C3?=\t =?UTF-8?Q?=BC=C3=9Fe?="), "Grüße");
    assert.equal(decoded("=?utf-8?B?8J+Y?= =?utf-8?B?gA==?="), "😀");
});

test("spaces between encoded words are left out, and those beside other words aren't", () => {
    assert.equal(decoded("=?utf-8?Q?one?= =?iso-8859-1?Q?=E9?= two =?utf-8?Q?three?="), "oneé two three");
});

test("what only looks like an encoded word stays as it is", () => {
    for (const text of ["=?", "a =? b ?= c", "=?utf-8?X?abc?=", "1 =?2? 3", "=?utf-8?Q?no end"]) {
        assert.equal(decoded(text), text);
    }
});

test("a field that goes on in the next lines is read as one", () => {
    const { head, body } = headIn(bytesOf(lines("Subject: Offer", " for the", "\troof", "X-Other : 1", "", "Text")));
    assert.equal(valueOf(head, "subject"), "Offer for the\troof");
    assert.equal(valueOf(head, "X-Other"), "1");
    assert.equal(body, 48);
});

test("a text begins behind the head though the empty line between them is missing", () => {
    const text = "Subject: Offer\nThis is the text: all of it";
    const { head, body } = headIn(bytesOf(text));
    assert.deepEqual(head.fields, [{ name: "Subject", value: "Offer" }]);
    assert.equal(text.slice(body), "This is the text: all of it");
});

test("a line of a head that isn't in UTF-8 doesn't spoil the others", () => {
    const { head } = headIn(joined([bytesOf("A: Grüße\n"), fromCharacters("B: Gr\xfc\xdfe\n"), bytesOf("\n")]));
    assert.deepEqual([valueOf(head, "A"), valueOf(head, "B")], ["Grüße", "Grüße"]);
});

test("the name of a file is put together from its pieces, whatever their order is", () => {
    const { value, about } = described(
        `attachment; filename*1*=%9Fe; filename*0*=utf-8''Gr%C3%BC%C3; filename*2=" (2).pdf"; size=5`,
    );
    assert.equal(value, "attachment");
    assert.equal(about.get("filename"), "Grüße (2).pdf");
    assert.equal(about.get("size"), "5");
});

test("the name of a file is read in all the ways that programs write it", () => {
    const names = [
        [`filename="a;b\\"c.txt"`, 'a;b"c.txt'],
        [`filename=my offer.pdf (the new one)`, "my offer.pdf"],
        [`filename="=?utf-8?B?w6kucGRm?="`, "é.pdf"],
        [`filename="? rates.txt"; filename*=iso-8859-1'en'%A3%20rates.txt`, "£ rates.txt"],
        [`filename*0="Ann's & Bob's "; filename*1="offer.pdf"`, "Ann's & Bob's offer.pdf"],
        [`filename*0="Rock'n'Roll "; filename*1*=f%C3%BCr.txt`, "Rock'n'Roll für.txt"],
        [`filename="never closed.txt`, "never closed.txt"],
        [`filename=`, ""],
    ];
    for (const [field, name] of names) assert.equal(described(`attachment; ${field}`).about.get("filename"), name);
});

test("people are read with their names and addresses, however they are written", () => {
    const fields: [string, ...string[]][] = [
        [`Anna Berg <anna@example.com>, ben@example.com`, "Anna Berg <anna@example.com>", "ben@example.com"],
        [`"Lind, Per" <per@example.com>`, "Lind, Per <per@example.com>"],
        [`Lind, Per <per@example.com>, Anna <a@example.com>`, "Lind, Per <per@example.com>", "Anna <a@example.com>"],
        [`ben@example.com (Ben (from the office))`, "Ben (from the office) <ben@example.com>"],
        [`"Anna \\"the roof\\" Berg" <a@example.com>`, `Anna "the roof" Berg <a@example.com>`],
        [`"'Anna Berg'" <a@example.com>`, "Anna Berg <a@example.com>"],
        [`"Anna :) (Sales)" <a@example.com>, b@example.com`, "Anna :) (Sales) <a@example.com>", "b@example.com"],
        [`"a@example.com" <a@example.com>`, "a@example.com"],
        [`Anna < a@example.com >, B <"b c"@example.com>`, "Anna <a@example.com>", `B <"b c"@example.com>`],
        [`=?utf-8?Q?J=C3=BCrgen=2C_the_first?= <j@example.com>`, "Jürgen, the first <j@example.com>"],
        [`Friends: a@example.com, B <b@example.com>;`, "a@example.com", "B <b@example.com>"],
        [`undisclosed-recipients:;`, "undisclosed-recipients"],
        [`a@example.com; b@example.com;`, "a@example.com", "b@example.com"],
        [`Anna <a@example.com`, "Anna <a@example.com>"],
        [` , ,`],
    ];
    for (const [field, ...people] of fields) assert.deepEqual(peopleIn(field).map(inFull), people, field);
});

test("a name can't turn around what is written behind it", () => {
    assert.deepEqual(peopleIn("Anna\u202e Berg\x07 <a@example.com>")[0].name, "Anna[U+202E] Berg[U+0007]");
});

test("dates are read in each shape that programs have written them in", () => {
    const at = Date.UTC(2026, 11, 24, 9, 11, 12);
    const dates: [string, number, number?][] = [
        ["Thu, 24 Dec 2026 10:11:12 +0100", at, 60],
        ["Thu, 24 Dec 2026 10:11:12 +0100 (CET)", at, 60],
        ["Thu, 24 Dec 2026 10.11.12 CET", at, 60],
        ["24 Dec 26 04:11:12 EST", at, -300],
        ["Thu, 24-Dec-2026 09:11:12 GMT", at, 0],
        ["Thu, 24 Dec 2026 09:11:12 -0000", at],
        ["Thu Dec 24 09:11:12 2026", at],
        ["Thu Dec 24 10:11:12 CET 2026", at, 60],
        ["Thu Dec 24 10:11:12 2026 +0100", at, 60],
        ["Thursday, December 24, 2026 9:11:12 AM", at],
        ["Thu, 24 Dec 2026 11:41:12 PM +1430", at, 870],
        ["2026-12-24T14:41:12.123+05:30", at, 330],
        ["2026.12.24 10:11:12 +0100", at, 60],
        ["2026.12.24. 09.11.12", at],
        ["2026.12.24", Date.UTC(2026, 11, 24)],
        ["Thu, 24 Dec 2026", Date.UTC(2026, 11, 24)],
        ["24 Dec 99 00:00:00 -0800", Date.UTC(1999, 11, 24, 8), -480],
    ];
    for (const [field, time, offset] of dates) assert.deepEqual(momentIn(field), { time, offset }, field);
});

test("what is no date is none, and no other day", () => {
    for (const field of ["", "yesterday", "Fri, 31 Feb 2026 10:00:00 +0000", "1 Foo 2026 10:00", "0000-00-00"]) {
        assert.equal(momentIn(field), undefined, field);
    }
});
