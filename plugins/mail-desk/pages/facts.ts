// The facts of a message: who wrote it to whom, and when.

import { type Content, format, ui, type Value } from "glint";
import { type Check, inWords } from "../mail/check.ts";
import type { Sent } from "../mail/dates.ts";
import type { Message } from "../mail/message.ts";
import { inFull, inShort, type Person } from "../mail/people.ts";
import { say } from "../words.ts";

/** How many people are named one by one. */
const FEW = 3;

export function factsOf(message: Message, check: Check | undefined): Content {
    const { kind, facts = [], from, sender, to, cc, bcc, replyTo, sent } = message;
    const senders = new Set(from.map(({ address }) => address.toLowerCase()));
    const answers = replyTo.filter(({ address }) => !senders.has(address.toLowerCase()));
    const all: (readonly [string, Value])[] = [
        [say("Kind"), kind],
        ...facts,
        [say("From"), from.slice(0, FEW).map(inFull).join(", ")],
        [say("Sent by"), sender && inFull(sender)],
        [say("To"), someOf(to)],
        [say("Copies"), someOf(cc)],
        [say("Hidden copies"), someOf(bcc)],
        [say("Sent"), sent && { date: sent.time }],
        [say("Sender's time"), sent && clockOf(sent)],
        [say("Answers go to"), someOf(answers)],
        [say("Checked"), check?.hasPassed ? inWords(check) : undefined],
    ];
    return ui.facts(all.filter(([, value]) => value));
}

/** Whether {@link factsOf} names only some of those who got the message. */
export const areMany = ({ to, cc, bcc }: Message): boolean => [to, cc, bcc].some(({ length }) => length > FEW);

function someOf(people: readonly Person[]): string {
    const names = people.slice(0, FEW).map(inShort).join(", ");
    return people.length > FEW ? say("{names} and {n} more", { names, n: people.length - FEW }) : names;
}

/** What the sender's clock showed, if it isn't what the person's own one did. */
function clockOf({ time, offset }: Sent): string | undefined {
    if (offset === undefined || offset === -new Date(time).getTimezoneOffset()) return undefined;
    const there = new Date(time + offset * 60_000);
    const day = [there.getUTCFullYear(), there.getUTCMonth(), there.getUTCDate()] as const;
    const minutes = Math.abs(offset);
    const rest = minutes % 60;
    const zone = `${Math.trunc(minutes / 60)}${rest ? `:${String(rest).padStart(2, "0")}` : ""}`;
    const clock = format.date(new Date(...day, there.getUTCHours(), there.getUTCMinutes()));
    return `${clock} (UTC${offset < 0 ? "\u2212" : "+"}${zone})`;
}

export const everybodyIn = ({ from, to, cc, bcc }: Message): Content =>
    ui.table<readonly [string, Person]>(
        [
            { title: say("Name"), value: ([, { name }]) => name },
            { title: say("Address"), value: ([, { address }]) => address },
            { title: say("Role"), value: ([role]) => role },
        ],
        [
            ...from.map((person) => [say("From"), person] as const),
            ...to.map((person) => [say("To"), person] as const),
            ...cc.map((person) => [say("Copy"), person] as const),
            ...bcc.map((person) => [say("Hidden copy"), person] as const),
        ],
        { id: "people" },
    );
