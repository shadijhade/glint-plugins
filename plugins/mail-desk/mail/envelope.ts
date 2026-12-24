// What stands first in the head of a message: who wrote it to whom, when, and about what.

import { visible } from "../bytes/names.ts";
import { momentIn, type Sent } from "./dates.ts";
import { decoded } from "./encoded.ts";
import { type Head, valueOf, valuesOf } from "./head.ts";
import { peopleIn, type Person } from "./people.ts";

export interface Envelope {
    readonly subject: string;
    readonly from: readonly Person[];
    /** Who sent it for them, if that was somebody else. */
    readonly sender?: Person;
    /** Whom an answer goes to, where the message says so. */
    readonly replyTo: readonly Person[];
    readonly to: readonly Person[];
    readonly cc: readonly Person[];
    readonly bcc: readonly Person[];
    readonly sent?: Sent;
}

export function envelopeIn(head: Head): Envelope {
    const all = (name: string): Person[] => valuesOf(head, name).flatMap(peopleIn);
    const [sender] = all("Sender");
    const from = writersIn(head);
    return {
        subject: subjectIn(head),
        from,
        sender: from.some(({ address }) => address === sender?.address) ? undefined : sender,
        replyTo: all("Reply-To"),
        to: all("To"),
        cc: all("Cc"),
        bcc: all("Bcc"),
        sent: momentOf(head),
    };
}

export const subjectIn = (head: Head): string => visible(decoded(valueOf(head, "Subject") ?? ""));

/** Who wrote it, or else who sent it. */
export function writersIn(head: Head): Person[] {
    const fields = ["From", "Sender", "Return-Path"].map((name) => peopleIn(valueOf(head, name) ?? ""));
    return fields.find(({ length }) => length > 0) ?? [];
}

/** When it was sent, or else when the last server got it. */
export function momentOf(head: Head): Sent | undefined {
    const received = valueOf(head, "Received") ?? "";
    return momentIn(valueOf(head, "Date") ?? "") ?? momentIn(received.slice(received.lastIndexOf(";") + 1));
}
