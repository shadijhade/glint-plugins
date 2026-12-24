import assert from "node:assert/strict";
import { test } from "node:test";
import { type Bytes, bytesOf, characters, fromCharacters, joined } from "../bytes/bytes.ts";
import { type Contact, contactsIn, pictureIn } from "../cards/contacts.ts";
import { contactsTable } from "../cards/table.ts";
import { desk, isQuick, lines, PICTURE } from "./making.ts";
import { CONTACT_BY_WINDOWS } from "./others.ts";

/** Reads contacts. Some of their texts are in the person's language. */
async function read(data: string | Bytes): Promise<Contact[]> {
    await desk();
    return contactsIn(typeof data === "string" ? bytesOf(data) : data);
}

/** A contact with these lines in it. */
const card = (...inside: readonly string[]): string => lines("BEGIN:VCARD", ...inside, "END:VCARD", "");

const factsOf = ({ facts }: Contact): string[] => facts.map(({ kind, label, value }) => `${label || kind}: ${value}`);

test("a contact that Windows wrote is read with all that is in it", async () => {
    const [contact, ...others] = await read(CONTACT_BY_WINDOWS);
    assert.equal(others.length, 0);
    const { name, first, last, note } = contact;
    assert.deepEqual([name, first, last], ["Dr. Jürgen Gröne; Sohn, S.", "Jürgen", "Gröne; Sohn, S."]);
    assert.deepEqual(factsOf(contact), [
        "company: Dachbau GmbH",
        "department: Sales",
        "job: Head of roofs",
        "mobile: +49 170 7654321",
        "workPhone: +49 30 1234567",
        "workMail: juergen@example.com",
        "homeAddress: Hauptstraße 5, 10115 Berlin, Germany",
        "birthday: 1985-04-12",
        "nickname: Jojo",
    ]);
    assert.equal(note, "Second line follows\nwith a comma, a semicolon; and a backslash \\ in it");
});

test("a contact of an old phone is read, though its version writes everything in another way", async () => {
    const [contact] = await read(
        joined([
            bytesOf(
                lines(
                    "BEGIN:VCARD",
                    "VERSION:2.1",
                    "N;ENCODING=QUOTED-PRINTABLE;CHARSET=UTF-8:M=C3=BC=",
                    "ller;J=C3=B6rg",
                    "",
                ),
            ),
            fromCharacters("ORG;CHARSET=ISO-8859-1:B\xe4ckerei\r\n"),
            bytesOf(
                lines(
                    "TEL;CELL;VOICE:0170 1",
                    "TEL;HOME;FAX:030 2",
                    "TEL;WORK:030 3",
                    "EMAIL;INTERNET:j@example.com",
                    "",
                ),
            ),
            bytesOf(
                lines(
                    "PHOTO;GIF;BASE64:R0lGODlhAQABAIAAAP8AAAAAACH5",
                    "BAAAAAAALAAAAAABAAEAAAICRAEAOw==",
                    "",
                    "END:VCARD",
                ),
            ),
        ]),
    );
    assert.equal(contact.name, "Jörg Müller");
    assert.deepEqual(factsOf(contact), [
        "company: Bäckerei",
        "mobile: 0170 1",
        "workPhone: 030 3",
        "fax: 030 2",
        "mail: j@example.com",
    ]);
    assert.deepEqual(pictureIn(contact), PICTURE);
});

test("a contact in the newest version is read, with its addresses in quotes and its phones as links", async () => {
    const photo = `PHOTO:data:image/gif;base64,${PICTURE.toBase64()}`;
    const [contact] = await read(
        card(
            "VERSION:4.0",
            "FN:Anna Berg",
            'TEL;VALUE=uri;TYPE="voice,cell":tel:+1-555-0100',
            'ADR;TYPE=work;LABEL="Main Street 1\\nBerlin":;;Main Street 1;Berlin;;10115;',
            "BDAY:--0412",
            "URL:https://example.com/a?b=1:2",
            photo.slice(0, 60),
            ` ${photo.slice(60)}`,
        ),
    );
    assert.deepEqual(factsOf(contact), [
        "mobile: +1-555-0100",
        "workAddress: Main Street 1, 10115 Berlin",
        "birthday: April 12",
        "website: https://example.com/a?b=1:2",
    ]);
    assert.deepEqual(pictureIn(contact), PICTURE);
});

test("what somebody called a number in Apple's contacts stands in place of its kind", async () => {
    const [contact] = await read(
        card(
            "FN:Kiosk",
            "item1.TEL:1",
            "item1.X-ABLabel:Behind the house",
            "item2.TEL;type=WORK:2",
            "item2.X-ABLabel:_$!<Work>!$_",
            "BDAY;X-APPLE-OMIT-YEAR=1604:1604-02-29",
        ),
    );
    assert.deepEqual(factsOf(contact), ["workPhone: 2", "Behind the house: 1", "birthday: February 29"]);
});

test("a line that is broken in the middle of a letter is put together again", async () => {
    const text = "FN:Köln – Wohnungsgenossenschaft";
    const bytes = bytesOf(text);
    for (let at = 4; at < bytes.length; at += 1) {
        const [contact] = await read(
            joined([
                bytesOf("BEGIN:VCARD\r\n"),
                bytes.subarray(0, at),
                bytesOf("\r\n "),
                bytes.subarray(at),
                bytesOf("\r\nEND:VCARD\r\n"),
            ]),
        );
        assert.equal(contact.name, text.slice(3));
    }
});

test("a contact without a name is called by what else there is of it", async () => {
    const nameOf = async (...inside: string[]) => (await read(card(...inside)))[0].name;
    assert.equal(await nameOf("N:Berg;Anna;B.;Dr.;Jr.", "FN:"), "Dr. Anna B. Berg Jr.");
    assert.equal(await nameOf("TEL:123", "ORG:Roofs;Sales", "EMAIL:a@example.com"), "Roofs");
    assert.equal(await nameOf("TEL:123", "EMAIL:a@example.com"), "a@example.com");
    assert.equal(await nameOf("TEL:123"), "123");
    assert.equal(await nameOf("NOTE:x"), "No name");
});

test("each contact of a file is taken as it stands there, also where one never ends", async () => {
    const parts = [card("FN:One", "TEL:1"), "BEGIN:VCARD\r\nFN:Two\r\n", card("FN:Three"), "BEGIN:VCARD\r\nFN:Four"];
    const contacts = await read(`\ufeff${parts.join("")}`);
    assert.deepEqual(
        contacts.map(({ name, bytes }) => [name, new TextDecoder().decode(bytes)]),
        [
            ["One", parts[0]],
            ["Two", `${parts[1]}END:VCARD\r\n`],
            ["Three", parts[2]],
            ["Four", `${parts[3]}\r\nEND:VCARD\r\n`],
        ],
    );
});

test("a contact in another one, as version 2.1 has it for an assistant, isn't taken for a third", async () => {
    const [contact, ...others] = await read(
        card("FN:Boss", "AGENT:", card("FN:Assistant", "TEL:2").trimEnd(), "TEL:1"),
    );
    assert.equal(others.length, 0);
    assert.deepEqual([contact.name, ...factsOf(contact)], ["Boss", "phone: 1"]);
});

test("a file in UTF-16 is read as any other", async () => {
    const text = card("FN:Jörg");
    const bytes = Uint8Array.from(`\ufeff${text}`, (sign) => sign.charCodeAt(0));
    const wide = joined(Array.from(bytes, (_, at) => Uint8Array.of(`\ufeff${text}`.charCodeAt(at), at ? 0 : 0xfe)));
    assert.equal((await read(wide))[0].name, "Jörg");
});

test("a picture that is on the web isn't there, and nothing is fetched for it", async () => {
    const [contact] = await read(card("FN:Anna", "PHOTO;VALUE=uri:https://example.com/anna.jpg"));
    assert.equal(pictureIn(contact), undefined);
});

test("a table of contacts has each of them in a row, and only columns with something in them", async () => {
    const cards = [
        card(
            "FN:Berg\\, Anna",
            "N:Berg;Anna",
            "item1.TEL;TYPE=CELL:+49 170 1",
            "item1.X-ABLabel:Boat",
            "TEL;TYPE=CELL:+49 170 2",
        ),
        card('FN:"Joe"', "NOTE:=1+1", "EMAIL:=cmd|' /C calc'!A0"),
        card("FN:Per", "NOTE:Two\\nlines", "TEL;TYPE=CELL:+1 (800) 555-0100"),
    ];
    const contacts = await read(cards.join(""));
    const table = [
        "\ufeffName,First name,Last name,Mobile phone,Mail,Note",
        '"Berg, Anna",Anna,Berg,"+49 170 1 (Boat), +49 170 2",,',
        '"""Joe""",,,,\'=cmd|\' /C calc\'!A0,\'=1+1',
        'Per,,,+1 (800) 555-0100,,"Two\nlines"',
        "",
    ];
    assert.equal(contactsTable(contacts), table.join("\r\n"));
    // Where a comma stands in numbers, Excel wants another sign between the columns.
    await desk({}, { decimal: ",", group: "." });
    assert.match(contactsTable(contacts), /^\ufeffName;First name;/);
});

test("contacts that are made to take long are read as fast as any other", async () => {
    const parts = [
        "item1.X-ABLABEL:a",
        "item1.TEL:1",
        "BEGIN:VCARD",
        " x",
        "PHOTO;BASE64:",
        "AAAA",
        'TEL;TYPE="',
        "N:;;;;;;",
        "=",
    ];
    for (const part of parts) {
        const text = `BEGIN:VCARD\r\nFN;QUOTED-PRINTABLE:\r\n${`${part}\r\n`.repeat(50_000)}`;
        await isQuick(part, async () => {
            const contacts = await read(text);
            contactsTable(contacts);
            contacts.forEach(pictureIn);
        });
    }
});

test("a file without contacts has none", async () => {
    for (const text of ["", "Hello\r\nworld", "BEGIN:VCALENDAR\r\nEND:VCALENDAR", characters(PICTURE)]) {
        assert.deepEqual(await read(text), []);
    }
});
