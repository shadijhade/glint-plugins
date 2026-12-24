// The order in which somebody looks through a calendar: what comes next, what repeats, and then what is over.

import { say } from "../words.ts";
import type { CalendarEvent } from "./calendar.ts";
import { clockOf } from "./days.ts";
import type { Rule } from "./rules.ts";

type Part = "next" | "again" | "past" | "undated";

const DAY = 86_400_000;

/** How many days there are at most from one time to the next. Whatever isn't here comes each day, or more often. */
const APART: ReadonlyMap<string, number> = new Map([
    ["WEEKLY", 7],
    ["MONTHLY", 31],
    ["YEARLY", 366],
]);

/**
 * All `events`, each with the title of the part that it is in. Of those to come the next one stands first. The others are
 * as the calendar has them, the last ones first.
 */
export function inParts(events: readonly CalendarEvent[], now: number): Map<CalendarEvent, string> {
    const parts = Map.groupBy(events, (event) => partOf(event, now));
    const found = new Map<CalendarEvent, string>();
    const add = (title: string, events: readonly CalendarEvent[] = []) => {
        for (const event of events) found.set(event, title);
    };
    add(say("To come"), parts.get("next")?.toReversed());
    add(say("Repeating"), parts.get("again"));
    add(say("Past"), parts.get("past"));
    add(say("Without a date"), parts.get("undated"));
    return found;
}

function partOf({ begin, end, rule }: CalendarEvent, now: number): Part {
    const over = end?.time ?? (begin && begin.time + (begin.isDay ? DAY : 0));
    if (over === undefined) return "undated";
    if (over > now) return "next";
    return rule && lastOver(rule, over) > now ? "again" : "past";
}

/** When all is over at the latest that a rule has, if the first of it is over then. */
function lastOver({ each, interval, count, until }: Rule, first: number): number {
    if (until) return clockOf(until) + DAY;
    return count ? first + count * interval * (APART.get(each) ?? 1) * DAY : Infinity;
}
