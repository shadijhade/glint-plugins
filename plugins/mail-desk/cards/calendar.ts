// Reads calendars (iCalendar, RFC 5545): events, tasks and notes, with their times as the person's clock shows them.

import type { Bytes } from "../bytes/bytes.ts";
import { visible } from "../bytes/names.ts";
import { type Person, personOf } from "../mail/people.ts";
import { say } from "../words.ts";
import { type Component, componentsIn } from "./components.ts";
import { clockOf, dayTimeIn, ownMoment } from "./days.ts";
import { type Line, partsOf, unescaped } from "./lines.ts";
import { type Rule, ruleIn } from "./rules.ts";
import { type Zone, zoneFrom, zonesWith } from "./zones.ts";

/** A time in a calendar. */
export interface Moment {
    /** When it is, in milliseconds since 1970. A whole day begins when it does for the person. */
    readonly time: number;
    /** What a clock shows then where the event is, as `clockOf` writes it. */
    readonly clock: number;
    readonly isDay: boolean;
    /** The name of the time zone there, if one is written. */
    readonly zone: string;
    /** Whether that zone is known. If it isn't, the time is the one that is written there. */
    readonly isSure: boolean;
}

/** Somebody who is asked to come, and what they said to that. */
export interface Guest extends Person {
    readonly answer: string;
}

export interface CalendarEvent {
    readonly kind: "event" | "task" | "note";
    readonly title: string;
    readonly place: string;
    /** What it says. Some programs write HTML there. */
    readonly text: string;
    /** The pages that belong to it, and what is attached to it. */
    readonly links: readonly string[];
    readonly begin?: Moment;
    /** Where it ends, or when a task is due. A whole day that it ends with isn't a part of it any more. */
    readonly end?: Moment;
    readonly rule?: Rule;
    /** The times that the rule has too many, and those that it hasn't. */
    readonly without: readonly Moment[];
    readonly also: readonly Moment[];
    /** The time at which it would be by the rule, if it is one of many and was changed. */
    readonly insteadOf?: Moment;
    readonly organizer?: Person;
    readonly guests: readonly Guest[];
    readonly status: string;
    readonly groups: string;
}

export interface Calendar {
    readonly name: string;
    /** What it is for, if it came by mail: "REQUEST", "CANCEL" or "REPLY". */
    readonly method: string;
    /** The last ones first. */
    readonly events: readonly CalendarEvent[];
}

const KINDS: ReadonlyMap<string, CalendarEvent["kind"]> = new Map([
    ["VEVENT", "event"],
    ["VTODO", "task"],
    ["VJOURNAL", "note"],
]);

const WHOLES = [...KINDS.keys(), "VTIMEZONE"];

export function calendarIn(bytes: Bytes): Calendar {
    const zones = new Map<string, Zone>();
    let name = "";
    let method = "";
    // They can stand behind the events that need them, so they are read before those.
    for (const component of componentsIn(bytes, WHOLES)) {
        const { textOf } = readerOf(component);
        const zone = component.name === "VTIMEZONE" ? zoneFrom(component) : undefined;
        if (zone) zones.set(textOf("TZID"), zone);
        name ||= textOf("X-WR-CALNAME") || textOf("NAME");
        method ||= textOf("METHOD").toUpperCase();
    }
    const events: CalendarEvent[] = [];
    const zoneOf = zonesWith(zones);
    for (const component of componentsIn(bytes, WHOLES)) {
        const kind = KINDS.get(component.name);
        if (kind) events.push(eventFrom(component, kind, (line) => momentsIn(line, zoneOf)));
    }
    return { name, method, events: events.sort((one, other) => timeOf(other) - timeOf(one)) };
}

/** What stands without a time comes last. */
const timeOf = ({ begin, end }: CalendarEvent): number => (begin ?? end)?.time ?? -Infinity;

function readerOf({ lines }: Component) {
    const all = (...names: string[]) => lines.filter(({ name }) => names.includes(name));
    const textOf = (name: string) => visible(unescaped(all(name)[0]?.value ?? ""));
    return { all, textOf };
}

function eventFrom(
    component: Component,
    kind: CalendarEvent["kind"],
    moments: (line: Line) => Moment[],
): CalendarEvent {
    const { all, textOf } = readerOf(component);
    const times = (...names: string[]) => all(...names).flatMap(moments);
    const [begin] = times("DTSTART");
    const [end = begin && behind(begin, textOf("DURATION"))] = times("DTEND", "DUE");
    const [organizer] = all("ORGANIZER").map(personIn);
    return {
        kind,
        title: textOf("SUMMARY"),
        place: textOf("LOCATION"),
        text: unescaped(all("DESCRIPTION", "COMMENT")[0]?.value ?? "").trim(),
        links: all("URL", "CONFERENCE", "ATTACH", "X-GOOGLE-CONFERENCE").map(({ value }) => value),
        begin,
        end,
        rule: ruleIn(all("RRULE")[0]?.value ?? ""),
        without: times("EXDATE"),
        also: times("RDATE"),
        insteadOf: times("RECURRENCE-ID")[0],
        organizer,
        guests: all("ATTENDEE").map((line) => ({ ...personIn(line), answer: answerIn(line) })),
        status: statusIn(textOf("STATUS")),
        groups: all("CATEGORIES")
            .flatMap(({ value }) => partsOf(value, ","))
            .map(visible)
            .join(", "),
    };
}

/** "20261224T100000", which can have more behind it: ",20261231T100000" or the end, "/PT1H". */
function momentsIn({ value, about }: Line, zoneOf: (name: string) => Zone | undefined): Moment[] {
    const zone = visible(about.get("TZID")?.[0] ?? "");
    return value.split(",").flatMap((part) => {
        const shown = dayTimeIn(part.split("/", 1)[0]);
        if (!shown?.year) return [];
        const clock = clockOf(shown);
        const isDay = shown.time === undefined;
        if (shown.isUtc) return [{ time: clock, clock, isDay, zone: "", isSure: true }];
        const known = isDay || !zone ? ownMoment : zoneOf(zone);
        return [{ time: (known ?? ownMoment)(clock), clock, isDay, zone: isDay ? "" : zone, isSure: Boolean(known) }];
    });
}

const DAY = 86_400_000;

/** Where something ends that begins then and lasts as long as "P1DT2H30M" says. */
function behind(begin: Moment, duration: string): Moment | undefined {
    const pattern = /^P(?:(\d{1,5})W)?(?:(\d{1,6})D)?(?:T(?:(\d{1,7})H)?(?:(\d{1,8})M)?(?:(\d{1,9})S)?)?$/i;
    const parts = pattern.exec(duration.replace(/^\+/, ""));
    if (!parts) return undefined;
    const [weeks, days, hours, minutes, seconds] = parts.slice(1).map((digits) => Number(digits ?? 0));
    const length = (weeks * 7 + days) * DAY + ((hours * 60 + minutes) * 60 + seconds) * 1000;
    return { ...begin, time: begin.time + length, clock: begin.clock + length };
}

/** "ORGANIZER;CN=Anna Berg:mailto:anna@example.com" */
const personIn = ({ value, about }: Line): Person => personOf(about.get("CN")?.[0] ?? "", value);

function answerIn({ about }: Line): string {
    switch (about.get("PARTSTAT")?.[0]?.toUpperCase()) {
        case "ACCEPTED":
            return say("Comes");
        case "DECLINED":
            return say("Doesn't come");
        case "TENTATIVE":
            return say("Maybe");
        case "DELEGATED":
            return say("Sends somebody else");
        default:
            return "";
    }
}

/** Only what somebody has to know: that it is as planned needs no word. */
function statusIn(status: string): string {
    switch (status.toUpperCase()) {
        case "CANCELLED":
            return say("Canceled");
        case "TENTATIVE":
            return say("Not sure yet");
        case "COMPLETED":
            return say("Done");
        case "IN-PROCESS":
            return say("Begun");
        default:
            return "";
    }
}
