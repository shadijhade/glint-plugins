import assert from "node:assert/strict";
import { test } from "node:test";
import { isForPerson, type Item } from "glint";
import { addBox, type Entry, entryOf, openEntry } from "../boxes/entries.ts";
import { type Bytes, bytesOf } from "../bytes/bytes.ts";
import { calendarIn } from "../cards/calendar.ts";
import { contactsIn, pictureIn } from "../cards/contacts.ts";
import { contactsTable, eventsTable } from "../cards/table.ts";
import { checkIn } from "../mail/check.ts";
import { doubtsAbout } from "../mail/doubts.ts";
import { asPage, asText } from "../mail/export.ts";
import type { Message } from "../mail/message.ts";
import { openMessage } from "../mail/open.ts";
import { textOf } from "../mail/text.ts";
import { writeMessage } from "../mail/write.ts";
import { desk, lines } from "./making.ts";
import { unpackedRtf, winmail } from "./making-outlook.ts";
import {
    BOX_BY_PYTHON,
    CONTACT_BY_WINDOWS,
    ENCRYPTED_BY_NET,
    MAIL_BY_PYTHON,
    MEETING_BY_WINDOWS,
    MESSAGE_BY_WINDOWS,
    SIGNED_BY_NET,
} from "./others.ts";

/** Does with a message all that the pages and commands do. */
async function goOver(message: Message): Promise<void> {
    doubtsAbout(message, textOf(message).blocks, checkIn(message.head, "example.com"));
    await asPage(message);
    asText(message);
    for (const file of message.attachments) await saidWell(async () => (await file.message?.()) ?? file.bytes());
    await writeMessage(message);
}

/** A damaged file may have a sentence for the person, but no fault in the code. */
async function saidWell(work: () => Promise<unknown>): Promise<void> {
    try {
        await work();
    } catch (error) {
        if (!isForPerson(error)) throw error;
        assert.match(error.message, /^\S.*[^.]$/);
    }
}

/** What reads the files, by the preview that shows them. */
const readers: Record<string, (item: Item) => Promise<unknown>> = {
    Message: async (item) => {
        await saidWell(() => entryOf(item));
        await saidWell(async () => goOver(await openMessage(item)));
    },
    Mailbox: async (item) => {
        const entries: Entry[] = [];
        await addBox(item, entries, () => Promise.resolve());
        for (const entry of entries) await saidWell(async () => goOver(await openEntry(entry)));
    },
    Contacts: async (item) => {
        const contacts = contactsIn(await item.bytes());
        contacts.forEach(pictureIn);
        contactsTable(contacts);
    },
    Calendar: async (item) => eventsTable(calendarIn(await item.bytes()).events),
};

const CALENDAR = lines(
    "BEGIN:VCALENDAR",
    "BEGIN:VTIMEZONE",
    "TZID:Home",
    "BEGIN:STANDARD",
    "DTSTART:19701025T030000",
    "RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=10",
    "TZOFFSETFROM:+0200",
    "TZOFFSETTO:+0100",
    "END:STANDARD",
    "END:VTIMEZONE",
    "BEGIN:VEVENT",
    "DTSTART;TZID=Home:20261224T100000",
    "DURATION:P1DT2H",
    "RRULE:FREQ=MONTHLY;BYDAY=2TU;UNTIL=20301231T000000Z",
    "EXDATE;TZID=Home:20270112T100000",
    'ATTENDEE;CN="Berg, Anna";PARTSTAT=ACCEPTED:mailto:anna@example.com',
    "DESCRIPTION:<b>Bring</b>\\n",
    "  the plans",
    "END:VEVENT",
    "END:VCALENDAR",
);

/** Files that are right, each with the name that it gets and with what reads it. */
const FILES: readonly (readonly [name: string, reader: string, data: Bytes])[] = [
    ["mail.eml", "Message", MAIL_BY_PYTHON],
    ["offer.msg", "Message", MESSAGE_BY_WINDOWS],
    ["meeting.msg", "Message", MEETING_BY_WINDOWS],
    ["signed.p7m", "Message", SIGNED_BY_NET],
    ["secret.p7m", "Message", ENCRYPTED_BY_NET],
    ["winmail.dat", "Message", winmail([0x18004, bytesOf("Offer\0")], [0x69003, unpackedRtf("{\\rtf1 Hello}")])],
    ["inbox.mbox", "Mailbox", BOX_BY_PYTHON],
    ["anna.vcf", "Contacts", bytesOf(CONTACT_BY_WINDOWS)],
    ["team.ics", "Calendar", bytesOf(CALENDAR)],
];

/** How many places of each file are tried. */
const PLACES = 150;

/** Has each file read again and again, each time with other damage at another place in it. */
async function damaged(damage: (whole: Bytes, at: number) => Bytes): Promise<void> {
    for (const [name, reader, whole] of FILES) {
        const step = Math.max(1, Math.floor(whole.length / PLACES));
        const files: Record<string, Bytes> = {};
        for (let at = 0; at < whole.length; at += step) files[`C:\\${at}\\${name}`] = damage(whole, at);
        const glint = await desk(files);
        for (const path of Object.keys(files)) await readers[reader](glint.item(path));
    }
}

test("files that are cut off anywhere are read as far as they go", () => damaged((whole, at) => whole.slice(0, at)));

test("a wrong byte anywhere breaks nothing but what it stands in", async () => {
    await damaged((whole, at) => whole.with(at, 0xff));
    await damaged((whole, at) => whole.with(at, whole[at] ^ 1));
});

test("lengths and places that are far too large lead nowhere", () =>
    damaged((whole, at) => {
        const bytes = whole.slice();
        new DataView(bytes.buffer).setUint32(Math.min(at, bytes.length - 4), 0x7fffffff, true);
        return bytes;
    }));

test("a part that stands there twice, or is missing, is no reason to stop", async () => {
    await damaged((whole, at) => Uint8Array.from([...whole.slice(0, at), ...whole.slice(at / 2)]));
    await damaged((whole, at) => Uint8Array.from([...whole.slice(0, at), ...whole.slice(at + 100)]));
});

test("the pages say what is wrong with a file, and nothing of it is a fault of the plugin", async () => {
    // There is no preview for a "winmail.dat", which only stands in messages.
    const files = FILES.filter(([name]) => !name.endsWith(".dat"));
    const cut = files.map(([name, , whole]) => [`C:\\${name}`, whole.slice(0, whole.length / 3)]);
    const glint = await desk(Object.fromEntries(cut));
    for (const [name, label] of files) {
        await glint.preview(label, `C:\\${name}`).catch((error) => assert.equal(error.cause.name, "Error", name));
    }
    assert.deepEqual(
        glint.log.filter((error) => !isForPerson(error)),
        [],
    );
});
