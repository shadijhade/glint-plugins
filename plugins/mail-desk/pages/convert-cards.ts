// Turns contacts and calendars into other kinds of files: tables, and contacts in one file or in single ones.

import type { Item } from "glint";
import { type Bytes, bytesOf, NEW_LINE } from "../bytes/bytes.ts";
import { fileName } from "../bytes/names.ts";
import { type CalendarEvent, calendarIn } from "../cards/calendar.ts";
import { type Contact, contactsIn } from "../cards/contacts.ts";
import { contactsTable, eventsTable } from "../cards/table.ts";
import { say } from "../words.ts";
import { type Failures, tried } from "./batch.ts";
import type { Conversion, Made } from "./convert.ts";

/** Writes a table of all contacts, and one of all events. */
export const toTables: Conversion = async (items, _, failures) => {
    const contacts = await contactsOf(items, failures);
    const events: CalendarEvent[] = [];
    for (const item of items.filter(({ type }) => type === "ics")) {
        await tried(failures, item, async () => {
            const found = calendarIn(await item.bytes()).events;
            if (found.length === 0) throw new Error(say("There are no events in it"));
            for (const event of found) events.push(event);
        });
    }
    const tables = [
        { count: contacts.length, name: say("Contacts"), write: () => contactsTable(contacts) },
        { count: events.length, name: say("Events"), write: () => eventsTable(events) },
    ];
    let made: Made = { count: 0 };
    for (const { count, name, write } of tables) {
        if (count === 0) continue;
        const last = await placeOf(items, name, "csv").write(write());
        made = { count: made.count + 1, last };
    }
    return made;
};

/** Writes each contact as a file of its own, into a folder beside the file that has them all. */
export const toSingleContacts: Conversion = async (items, { progress }, failures) => {
    let made: Made = { count: 0 };
    for (const item of items.filter(({ type }) => type === "vcf")) {
        await tried(failures, item, async () => {
            const contacts = await contactsFrom(item);
            if (contacts.length < 2) throw new Error(say("There is only one contact in it"));
            const folder = await item.beside(item.stem).makeFolder();
            for (const [done, contact] of contacts.entries()) {
                await progress(done, contacts.length, contact.name);
                const name = fileName(`${contact.name}.vcf`, `${say("Contact")}.vcf`);
                await folder.inside(name).write(linesOf(contact));
                made = { count: made.count + 1, last: folder };
            }
        });
    }
    return made;
};

/** Writes the contacts of all files into one. */
export const toOneFile: Conversion = async (items, _, failures) => {
    const contacts = await contactsOf(items, failures);
    if (contacts.length === 0) return { count: 0 };
    return { count: 1, last: await placeOf(items, say("Contacts"), "vcf").write(contacts.flatMap(linesOf)) };
};

async function contactsOf(items: readonly Item[], failures: Failures): Promise<Contact[]> {
    const contacts: Contact[] = [];
    for (const item of items.filter(({ type }) => type === "vcf")) {
        await tried(failures, item, async () => {
            for (const contact of await contactsFrom(item)) contacts.push(contact);
        });
    }
    return contacts;
}

async function contactsFrom(item: Item): Promise<readonly Contact[]> {
    const contacts = contactsIn(await item.bytes());
    if (contacts.length === 0) throw new Error(say("There are no contacts in it"));
    return contacts;
}

/** What comes from one file is called like that. */
const placeOf = ([first, ...others]: readonly Item[], name: string, type: string) =>
    first.beside(`${others.length > 0 ? name : first.stem}.${type}`);

/** The contact as it stands in its file. Behind the last one there, the end of the line can be missing. */
const linesOf = ({ bytes }: Contact): Bytes[] => (bytes.at(-1) === NEW_LINE ? [bytes] : [bytes, bytesOf("\r\n")]);
