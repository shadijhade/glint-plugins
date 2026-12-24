// What Outlook saves as a message and is none: appointments, contacts, tasks, and reports on what became of a mail.

import { format } from "glint";
import { visible } from "../bytes/names.ts";
import { ownMoment } from "../cards/days.ts";
import type { Message } from "../mail/message.ts";
import { say } from "../words.ts";
import { type Kept, OF_MESSAGE } from "./properties.ts";

type Fact = readonly [string, string];

interface Kind {
    /** How the name begins that Outlook has for it. */
    readonly start: string;
    readonly kind: string;
    readonly read?: (kept: Kept) => Promise<Fact[]>;
}

/** The kinds that are no mail, the longer names first. */
const kinds = (): Kind[] => [
    { start: "report.ipm.note.ndr", kind: say("Report that a message could not be delivered") },
    { start: "report.ipm.note.dr", kind: say("Report that a message was delivered") },
    { start: "report.ipm.note.ipnrn", kind: say("Report that a message was read") },
    { start: "report.ipm.note.ipnnrn", kind: say("Report that a message was deleted without being read") },
    { start: "ipm.schedule.meeting.canceled", kind: say("Canceled meeting"), read: aboutAppointment },
    { start: "ipm.schedule.meeting.resp.pos", kind: say("Accepted invitation"), read: aboutAppointment },
    { start: "ipm.schedule.meeting.resp.neg", kind: say("Declined invitation"), read: aboutAppointment },
    { start: "ipm.schedule.meeting.resp.tent", kind: say("Invitation accepted for now"), read: aboutAppointment },
    { start: "ipm.schedule.meeting", kind: say("Invitation"), read: aboutAppointment },
    { start: "ipm.appointment", kind: say("Appointment"), read: aboutAppointment },
    { start: "ipm.contact", kind: say("Contact"), read: aboutContact },
    { start: "ipm.distlist", kind: say("List of contacts") },
    { start: "ipm.task", kind: say("Task"), read: aboutTask },
    { start: "ipm.stickynote", kind: say("Note") },
    { start: "ipm.activity", kind: say("Journal entry") },
];

export async function aboutKind(kept: Kept): Promise<Pick<Message, "kind" | "facts">> {
    const own = ((await kept.properties.text(OF_MESSAGE.kind)) ?? "").toLowerCase();
    const { kind, read } = kinds().find(({ start }) => own.startsWith(start)) ?? {};
    const facts = (await read?.(kept))?.map(([name, value]) => [name, visible(value)] as const);
    return { kind, facts: facts?.filter(([, value]) => value) };
}

/** The sets that properties have their numbers in (MS-OXPROPS 1.3.2), by the start of their names. */
const APPOINTMENT = 0x00062002;
const TASK = 0x00062003;
const CONTACT = 0x00062004;

async function aboutAppointment({ properties, named }: Kept): Promise<Fact[]> {
    const ids = [0x820d, 0x820e, 0x8215, 0x8208].map((id) => named(APPOINTMENT, id));
    const [begin, end, isWholeDay, place] = await Promise.all(ids);
    const time = !properties.number(isWholeDay);
    return [
        [say("Begins"), dateIn(properties.number(begin), time)],
        [say("Ends"), dateIn(properties.number(end), time)],
        [say("Place"), (await properties.text(place)) ?? ""],
    ];
}

async function aboutTask({ properties, named }: Kept): Promise<Fact[]> {
    const [begin, due, done] = await Promise.all([0x8104, 0x8105, 0x8102].map((id) => named(TASK, id)));
    const part = properties.number(done);
    return [
        [say("Begins"), dayIn(properties.number(begin))],
        [say("Due"), dayIn(properties.number(due))],
        [say("Done"), part === undefined ? "" : say("{n} percent", { n: Math.round(part * 100) })],
    ];
}

async function aboutContact({ properties, named }: Kept): Promise<Fact[]> {
    const textOf = async (id: number) => (await properties.text(id)) ?? "";
    const own = async (id: number) => textOf(await named(CONTACT, id));
    const mails = await Promise.all([0x8083, 0x8093, 0x80a3].map(own));
    return [
        [say("Name"), await textOf(0x3001)],
        [say("Company"), await textOf(0x3a16)],
        [say("Job"), await textOf(0x3a17)],
        [say("Mail"), format.list(mails.filter(Boolean))],
        [say("Work phone"), await textOf(0x3a08)],
        [say("Mobile phone"), await textOf(0x3a1c)],
        [say("Home phone"), await textOf(0x3a09)],
        [say("Birthday"), dateIn(properties.number(0x3a42), false)],
        [say("Work address"), await own(0x801b)],
        [say("Home address"), await own(0x801a)],
    ];
}

const dateIn = (moment: number | undefined, time: boolean): string =>
    moment === undefined ? "" : format.date(new Date(moment), { time });

/** The day of a task. Outlook writes its midnight as if everybody's clock showed UTC. */
const dayIn = (midnight: number | undefined): string =>
    dateIn(midnight === undefined ? undefined : ownMoment(midnight), false);
