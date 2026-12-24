// The page of a file with contacts: one of them with all that is known, or many as a table.

import { type Content, format, pictureOf, ui } from "glint";
import type { Bytes } from "../bytes/bytes.ts";
import { type Contact, contactsIn, type Fact, pictureIn } from "../cards/contacts.ts";
import { dayTimeIn } from "../cards/days.ts";
import { nameOf } from "../cards/kinds.ts";
import { readPlain } from "../text/plain.ts";
import { say } from "../words.ts";
import type { Around, Sheet } from "./reader.ts";
import { searchedRows } from "./rows.ts";
import { textOn } from "./text.ts";

export async function contactsSheet(bytes: Bytes, title: string, { put }: Around): Promise<Sheet> {
    const contacts = contactsIn(bytes);
    if (contacts.length === 0) throw new Error(say("There are no contacts in it"));
    if (contacts.length === 1) return contactSheet(contacts[0]);
    const firstOf = (kinds: RegExp) => (contact: Contact) => contact.facts.find(({ kind }) => kinds.test(kind))?.value;
    const table = searchedRows(contacts, {
        columns: [
            { title: say("Name"), value: "name" },
            { title: say("Phone"), value: firstOf(/mobile|phone/i) },
            { title: say("Mail"), value: firstOf(/mail/i) },
            { title: say("Company"), value: firstOf(/company/) },
        ],
        textsOf: ({ name, note, facts }) => [name, note, ...facts.map(({ value }) => value)],
        open: async (contact) => put(await contactSheet(contact)),
    });
    return { title, content: () => [table()] };
}

/** How large the picture of somebody is at most, in pixels. */
const LARGEST = 240;

async function contactSheet(contact: Contact): Promise<Sheet> {
    const { name, facts, note } = contact;
    const picture = pictureIn(contact);
    const text = await textOn({ blocks: readPlain(note), webPictures: 0, pictureAt: () => undefined }, []);
    const content: Content[] = [
        picture && ui.picture(pictureOf(picture).fit(LARGEST, LARGEST), name),
        ui.facts(facts.map((fact) => [fact.label || nameOf(fact.kind), valueOf(fact)] as const)),
        ...text,
    ];
    return { title: name, content: () => content };
}

/** Days are written as the person writes them. */
function valueOf({ kind, value }: Fact): string {
    const { year, month, day } = (kind === "birthday" || kind === "anniversary" ? dayTimeIn(value) : undefined) ?? {};
    return year && month ? format.date(new Date(year, month - 1, day), { time: false }) : value;
}
