// What a list says of a message. For that its head is enough, and nothing else of it is read.

import { visible } from "../bytes/names.ts";
import { say } from "../words.ts";
import { decoded } from "./encoded.ts";
import { momentOf, subjectIn, writersIn } from "./envelope.ts";
import { type Head, valueOf } from "./head.ts";
import { inShort, peopleIn, type Person } from "./people.ts";

export interface Summary {
    readonly subject: string;
    /** Names, and addresses where there are none. */
    readonly from: string;
    readonly to: string;
    /** That of the sender. */
    readonly address: string;
    /** In milliseconds since 1970. */
    readonly sent?: number;
    /** What it was filed under. */
    readonly labels: string;
}

export function summaryIn(head: Head): Summary {
    const from = writersIn(head);
    return {
        subject: subjectIn(head),
        from: namesOf(from),
        to: namesOf(peopleIn(valueOf(head, "To") ?? "")),
        address: from[0]?.address ?? "",
        sent: momentOf(head)?.time,
        labels: labelsIn(head),
    };
}

/** How many people a list names. */
const MOST = 10;

export function namesOf(people: readonly Person[]): string {
    const names = people.slice(0, MOST).map(inShort).join(", ");
    return people.length > MOST ? `${names} …` : names;
}

/** With this bit, Thunderbird has deleted a message that is still in the file. */
const IS_DELETED = 8;

/** Gmail writes its labels into the head, and Thunderbird what became of the message. */
function labelsIn(head: Head): string {
    const status = parseInt(valueOf(head, "X-Mozilla-Status") ?? "0", 16);
    if (status & IS_DELETED) return say("Deleted");
    return visible(decoded(valueOf(head, "X-Gmail-Labels") ?? "")).replace(/,(?=\S)/g, ", ");
}
