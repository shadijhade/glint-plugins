// The page of a calendar: one event with its time, place and people, or many as a table.

import { type Column, type Content, format, ui } from "glint";
import type { Bytes } from "../bytes/bytes.ts";
import { type Calendar, type CalendarEvent, calendarIn, type Guest } from "../cards/calendar.ts";
import { dayTimeOf } from "../cards/days.ts";
import { inParts } from "../cards/order.ts";
import { inWords } from "../cards/rules.ts";
import { textOf } from "../cards/text.ts";
import { inFull } from "../mail/people.ts";
import { say } from "../words.ts";
import type { Around, Sheet } from "./reader.ts";
import { searchedRows } from "./rows.ts";
import { textOn } from "./text.ts";
import { lengthOf, momentInWords, spanInWords, spanThere } from "./times.ts";

export async function calendarSheet(bytes: Bytes, title: string, { put }: Around): Promise<Sheet> {
    const calendar = calendarIn(bytes);
    const { name, events } = calendar;
    if (events.length === 0) throw new Error(say("There are no events in it"));
    if (events.length === 1) return eventSheet(events[0], calendar);
    const parts = inParts(events, Date.now());
    const table = searchedRows([...parts.keys()], {
        columns: columnsOf(events),
        textsOf: ({ title, place, text, guests }) => [title, place, text, ...guests.map(inFull)],
        group: (event) => parts.get(event) ?? "",
        open: async (event) => put(await eventSheet(event, calendar)),
    });
    return { title: name || title, content: () => [table()] };
}

function columnsOf(events: readonly CalendarEvent[]): Column<CalendarEvent>[] {
    const kind = { title: say("Kind"), value: ({ kind }: CalendarEvent) => kindInWords(kind) };
    return [
        { title: say("Event"), value: ({ title }) => title || say("No title") },
        { title: say("Begins"), value: ({ begin, end }) => (begin ?? end)?.time, kind: "date" },
        { title: say("Lasts"), value: lengthOf },
        { title: say("Place"), value: "place" },
        { title: say("Repeats"), value: (event) => repeats(event)[0]?.[1] },
        ...(events.some(({ kind }) => kind !== "event") ? [kind] : []),
    ];
}

function kindInWords(kind: CalendarEvent["kind"]): string {
    if (kind === "event") return say("Event");
    return kind === "task" ? say("Task") : say("Note");
}

async function eventSheet(event: CalendarEvent, { method }: Calendar): Promise<Sheet> {
    const { title, guests, begin: { zone = "", isSure = true } = {} } = event;
    const text = await textOn({ blocks: textOf(event), webPictures: 0, pictureAt: () => undefined }, []);
    const content: Content[] = [
        method === "CANCEL" && ui.note(say("It is canceled"), "warn"),
        method === "REPLY" && ui.note(say("It is an answer to an invitation")),
        !isSure &&
            ui.note(say("The time zone “{zone}” isn't known here, so the times are shown as they are there", { zone })),
        ui.facts(factsOf(event).filter(([, value]) => value)),
        guests.length > 0 && guestsIn(guests),
        ...text,
    ];
    return { title: title || say("No title"), content: () => content };
}

/** How many days are named one by one. */
const FEW_DAYS = 10;

function factsOf(event: CalendarEvent): [string, string][] {
    const { kind, begin, end, place, without, also, insteadOf, organizer, status, groups } = event;
    const some = (moments: typeof without) => format.list(moments.slice(0, FEW_DAYS).map(momentInWords));
    return [
        [say("Kind"), kind === "event" ? "" : kindInWords(kind)],
        [say("When"), spanInWords(event)],
        [say("Due"), !begin && end ? momentInWords(end) : ""],
        [say("There"), spanThere(event)],
        [say("Place"), place],
        ...repeats(event),
        [say("Not on"), some(without)],
        [say("Also on"), some(also)],
        [say("In place of"), insteadOf ? momentInWords(insteadOf) : ""],
        [say("Organizer"), organizer ? inFull(organizer) : ""],
        [say("Status"), status],
        [say("Groups"), groups],
    ];
}

const repeats = ({ rule, begin }: CalendarEvent): [string, string][] =>
    rule ? inWords(rule, begin && dayTimeOf(begin.clock)) : [];

const guestsIn = (guests: readonly Guest[]): Content =>
    ui.table<Guest>(
        [
            { title: say("Guest"), value: ({ name, address }) => name || address },
            { title: say("Answer"), value: "answer" },
            { title: say("Address"), value: "address" },
        ],
        guests,
        { id: "guests" },
    );
