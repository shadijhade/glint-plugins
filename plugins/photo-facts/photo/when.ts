// The clock of a camera. It seldom says in which zone it is, so a time is taken as it stands there.

import { format } from "glint";

/** What a clock shows, as the milliseconds since 1970 of one in Greenwich that shows the same. */
export type ClockTime = number;

/**
 * A time as EXIF has it ("2026:12:23 14:05:06"), as XMP does ("2026-12-23T14:05:06.12+01:00"), or as IPTC's day and time
 * are when they are listed ("20261223, 140506"). Some cameras have their own signs between the numbers, and some photos
 * have only the day.
 */
const WRITTEN = /(\d{4})[-:/.]?(\d\d)[-:/.]?(\d\d)(?:[T ,]+(\d\d)[:.]?(\d\d)(?:[:.]?(\d\d)(?:\.(\d+))?)?)?/;

/** The time that a text says. A camera whose clock isn't set writes zeros or blanks, and that is none. */
export function clockTimeIn(text: string): ClockTime | undefined {
    const [, year, month, day, hour = "00", minute = "00", second = "00", part = "0"] = WRITTEN.exec(text) ?? [];
    const written = `${year}-${month}-${day}T${hour}:${minute}:${second}`;
    const time = Date.parse(`${written}Z`);
    // The 31st of June would be the 1st of July.
    const isTime = Number(year) > 0 && !Number.isNaN(time) && new Date(time).toISOString().startsWith(written);
    return isTime ? time + Math.floor(Number(`0.${part}`) * 1000) : undefined;
}

/**
 * The time that a person has typed. It is none when more than a zone stands beside it: "2026-05-03 7:14" doesn't mean
 * midnight.
 */
export const typedTimeIn = (text: string): ClockTime | undefined =>
    /^(?:Z|[+-]\d\d:?\d\d)?$/.test(text.replace(WRITTEN, "").trim()) ? clockTimeIn(text) : undefined;

/** `text` with another time in the place of the one it says. All else in it stays, and it is as long as before. */
export function withTime(text: string, time: ClockTime): string {
    const digits = new Date(time).toISOString().replace(/\D/g, "").slice(0, 14);
    let next = 0;
    // The part of a second that can follow is as it was.
    return text.replace(WRITTEN, (written) => written.replace(/\d/g, (digit) => digits[next++] ?? digit));
}

/** "2026-12-23 14:05:06", which is the same everywhere and is in order when it is sorted. */
export const isoText = (time: ClockTime): string => new Date(time).toISOString().slice(0, 19).replace("T", " ");

/** The time as it is written in the person's region, with seconds. */
export const longText = (time: ClockTime): string => format.date(time, { seconds: true, timeZone: "UTC" });

/** What a clock on this PC shows at a moment. */
export const clockTimeOf = (moment: Date): ClockTime => moment.getTime() - moment.getTimezoneOffset() * 60_000;

/** The moment at which a clock on this PC shows `time`, for a column of dates. */
export function dateOf(time: ClockTime): Date {
    const [year, month, day, hour, minute, second] = isoText(time).split(/\D/).map(Number);
    return new Date(year, month - 1, day, hour, minute, second);
}
