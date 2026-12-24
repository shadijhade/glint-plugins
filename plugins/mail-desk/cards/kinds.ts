// What can be known of a contact, and what it is called.

import { say } from "../words.ts";

/** In the order in which a page and a table show it. */
export const KINDS = [
    "company",
    "department",
    "job",
    "mobile",
    "workPhone",
    "homePhone",
    "phone",
    "fax",
    "workMail",
    "homeMail",
    "mail",
    "workAddress",
    "homeAddress",
    "address",
    "birthday",
    "anniversary",
    "website",
    "chat",
    "nickname",
    "groups",
] as const;

export type Kind = (typeof KINDS)[number];

export function nameOf(kind: Kind): string {
    const names: Record<Kind, string> = {
        company: say("Company"),
        department: say("Department"),
        job: say("Job"),
        mobile: say("Mobile phone"),
        workPhone: say("Work phone"),
        homePhone: say("Home phone"),
        phone: say("Phone"),
        fax: say("Fax"),
        workMail: say("Work mail"),
        homeMail: say("Home mail"),
        mail: say("Mail"),
        workAddress: say("Work address"),
        homeAddress: say("Home address"),
        address: say("Address"),
        birthday: say("Birthday"),
        anniversary: say("Anniversary"),
        website: say("Website"),
        chat: say("Chat"),
        nickname: say("Nickname"),
        groups: say("Groups"),
    };
    return names[kind];
}
