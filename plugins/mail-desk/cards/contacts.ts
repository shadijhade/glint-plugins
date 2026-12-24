// Reads contacts: vCard in its versions 2.1, 3.0 and 4.0 (RFC 6350).

import type { Bytes } from "../bytes/bytes.ts";
import { fromBase64, fromDataAddress } from "../bytes/encodings.ts";
import { visible } from "../bytes/names.ts";
import { say } from "../words.ts";
import { type Component, componentsIn } from "./components.ts";
import { dayOfYear, dayTimeIn } from "./days.ts";
import { type Kind, KINDS } from "./kinds.ts";
import { type Line, linesIn, partsOf, unescaped } from "./lines.ts";

export interface Contact {
    readonly name: string;
    readonly first: string;
    readonly last: string;
    readonly facts: readonly Fact[];
    readonly note: string;
    /** The contact as it stands in the file. */
    readonly bytes: Bytes;
}

/** Something that is known of a contact. */
export interface Fact {
    readonly kind: Kind;
    /** What the person called it, if that isn't one of the usual names. */
    readonly label: string;
    /** A day is written as "1985-04-12". One without a year is in words. */
    readonly value: string;
}

export function contactsIn(bytes: Bytes): Contact[] {
    const contacts: Contact[] = [];
    for (const component of componentsIn(bytes, ["VCARD"])) {
        if (component.name === "VCARD") contacts.push(contactFrom(component));
    }
    return contacts;
}

function contactFrom({ lines, bytes }: Component): Contact {
    const valueOf = (name: string): string => lines.find((line) => line.name === name)?.value ?? "";
    const [last = "", first = "", middle = "", before = "", behind = ""] = partsOf(valueOf("N"), ";").map(visible);
    const labels = labelsIn(lines);
    const facts = lines
        .flatMap((line) => factsIn(line).map((fact) => ({ ...fact, label: labels.get(line.group) ?? "" })))
        .filter(({ value }) => value)
        .sort((one, other) => KINDS.indexOf(one.kind) - KINDS.indexOf(other.kind));
    const names = [
        visible(unescaped(valueOf("FN"))),
        [before, first, middle, last, behind].filter(Boolean).join(" "),
        ...[/company/, /mail/i, /mobile|phone/i].map((kinds) => facts.find(({ kind }) => kinds.test(kind))?.value),
    ];
    return {
        name: names.find(Boolean) ?? say("No name"),
        first,
        last,
        facts,
        note: lines
            .filter(({ name }) => name === "NOTE")
            .map(({ value }) => unescaped(value).trim())
            .join("\n\n"),
        bytes,
    };
}

/** What the person called things, by their groups: "Kiosk" for "item1.TEL" where there is "item1.X-ABLABEL:Kiosk". */
function labelsIn(lines: readonly Line[]): Map<string, string> {
    // Apple writes the usual names in such signs, and the line itself says the same.
    const own = lines.filter(({ group, name, value }) => group && name === "X-ABLABEL" && !value.startsWith("_$!<"));
    return new Map(own.map(({ group, value }) => [group, visible(unescaped(value))]));
}

const CHATS = new Set([
    "IMPP",
    "X-AIM",
    "X-ICQ",
    "X-JABBER",
    "X-MSN",
    "X-QQ",
    "X-SKYPE",
    "X-SKYPE-USERNAME",
    "X-YAHOO",
]);

function factsIn(line: Line): Omit<Fact, "label">[] {
    const { name, value } = line;
    const one = (kind: Kind, value: string) => [{ kind, value }];
    const text = () => visible(unescaped(value));
    if (CHATS.has(name)) return one("chat", text());
    switch (name) {
        case "TEL":
            return one(phoneOf(line), text().replace(/^tel:/i, ""));
        case "EMAIL":
            return one(byPlace(line, "workMail", "homeMail", "mail"), text());
        case "ADR":
            return one(byPlace(line, "workAddress", "homeAddress", "address"), addressIn(value));
        case "ORG": {
            const [company, ...departments] = partsOf(value, ";").map(visible);
            return [...one("company", company), ...one("department", departments.filter(Boolean).join(", "))];
        }
        case "TITLE":
            return one("job", text());
        case "BDAY":
            return one("birthday", dayIn(value));
        case "ANNIVERSARY":
        case "X-ANNIVERSARY":
            return one("anniversary", dayIn(value));
        case "URL":
        case "X-SOCIALPROFILE":
            return one("website", text());
        case "NICKNAME":
            return one("nickname", text());
        case "CATEGORIES":
            return one("groups", partsOf(value, ",").map(visible).join(", "));
        default:
            return [];
    }
}

/** Whether a line says this of its value, as "work" in "TEL;TYPE=WORK,VOICE" and in `TEL;TYPE="voice,work"`. */
const isOfType = ({ about }: Line, word: string): boolean =>
    (about.get("TYPE") ?? []).some((types) => types.toLowerCase().split(",").includes(word));

/** Which of the kinds it is: the one for work, the one for at home, or the one where that isn't said. */
function byPlace(line: Line, work: Kind, home: Kind, other: Kind): Kind {
    if (isOfType(line, "work")) return work;
    return isOfType(line, "home") ? home : other;
}

function phoneOf(line: Line): Kind {
    if (isOfType(line, "fax")) return "fax";
    if (isOfType(line, "cell") || isOfType(line, "iphone")) return "mobile";
    return byPlace(line, "workPhone", "homePhone", "phone");
}

/** The parts of an address in the order in which most countries write them. */
function addressIn(value: string): string {
    const [box, more, street, town, region, code, country] = partsOf(value, ";").map(visible);
    return [street, more, box, [code, town].filter(Boolean).join(" "), region, country].filter(Boolean).join(", ");
}

/** Some address books know no date without a year. Apple writes this one there. */
const NO_YEAR = 1604;

function dayIn(value: string): string {
    const day = dayTimeIn(value);
    if (!day) return visible(unescaped(value));
    if (!day.year || day.year === NO_YEAR) return dayOfYear(day);
    const [year, month, date] = [day.year, day.month, day.day].map((number) => String(number).padStart(2, "0"));
    return `${year}-${month}-${date}`;
}

/** The picture in a contact. One that is somewhere on the web isn't fetched. */
export function pictureIn({ bytes }: Contact): Bytes | undefined {
    for (const { name, value } of linesIn(bytes)) {
        if (name !== "PHOTO" && name !== "LOGO") continue;
        if (/^data:/i.test(value)) return fromDataAddress(value);
        if (!/^\w+:/.test(value)) return fromBase64(value);
    }
    return undefined;
}
