// Writes the times of events as the person reads them.

import { app, format, type Value } from "glint";
import type { CalendarEvent, Moment } from "../cards/calendar.ts";
import { ownMoment } from "../cards/days.ts";
import { say } from "../words.ts";

type Style = Pick<Intl.DateTimeFormatOptions, "dateStyle" | "timeStyle" | "timeZone">;

/** "Thursday, December 24, 2026 at 10:00 – 11:30 AM" */
export const spanInWords = ({ begin, end }: CalendarEvent): string =>
    begin
        ? rangeOf(begin.time, lastOf(begin.time, end?.time, begin), { dateStyle: "full", timeStyle: styleOf(begin) })
        : "";

/** The same on a clock where the event is, if that shows another time than the person's one. */
export function spanThere({ begin, end }: CalendarEvent): string {
    if (!begin?.isSure || begin.time === ownMoment(begin.clock)) return "";
    const style: Style = { dateStyle: "medium", timeStyle: styleOf(begin), timeZone: "UTC" };
    return begin.zone && `${rangeOf(begin.clock, lastOf(begin.clock, end?.clock, begin), style)} (${begin.zone})`;
}

export const momentInWords = ({ time, isDay }: Moment): string => format.date(time, { time: !isDay });

const styleOf = ({ isDay }: Moment): "short" | undefined => (isDay ? undefined : "short");

/** The last moment of something. A day that is its end doesn't belong to it any more. */
const lastOf = (begin: number, end = begin, { isDay }: Moment): number => Math.max(begin, isDay ? end - 1 : end);

const rangeOf = (begin: number, end: number, style: Style): string =>
    new Intl.DateTimeFormat(app.region, { numberingSystem: "latn", ...style }).formatRange(begin, end);

const DAY = 86_400_000;

/** How long an event lasts, for a table. */
export function lengthOf({ begin, end }: CalendarEvent): Value {
    if (!begin) return undefined;
    const length = (end ?? begin).time - begin.time;
    if (!begin.isDay) return length > 0 ? { duration: length / 1000 } : undefined;
    const days = Math.round(length / DAY);
    return days > 1 ? say("{n} days", { n: days }) : say("All day");
}
