// Days and times as contacts and calendars write them: "19850412", "1985-04-12", "--0412" and "20261224T101112Z".

import { app } from "glint";

/** What a calendar and a clock on a wall show, wherever that is. */
export interface DayTime {
    /** It is missing for a birthday of somebody who doesn't say how old they are. */
    readonly year?: number;
    readonly month: number;
    readonly day: number;
    /** The time of the day in milliseconds. It is missing for a whole day. */
    readonly time?: number;
    /** Whether the clock is in UTC. */
    readonly isUtc: boolean;
}

export function dayTimeIn(value: string): DayTime | undefined {
    const [, year, month, day, clock = ""] = /^\s*(?:(\d{4})-?|--)(\d\d)-?(\d\d)(?:T(.{1,40}))?\s*$/i.exec(value) ?? [];
    if (!day || !isDay(Number(month), Number(day))) return undefined;
    const [, hour, minute, second = "0", utc] = /^(\d\d):?(\d\d):?(\d\d)?(?:\.\d+)?(Z?)/i.exec(clock) ?? [];
    const time = hour ? ((Number(hour) * 60 + Number(minute)) * 60 + Number(second)) * 1000 : undefined;
    return { year: year ? Number(year) : undefined, month: Number(month), day: Number(day), time, isUtc: Boolean(utc) };
}

const isDay = (month: number, day: number): boolean => month >= 1 && month <= 12 && day >= 1 && day <= 31;

/** The day and time as one number: the moment at which a clock in UTC shows them, in milliseconds since 1970. */
export const clockOf = ({ year = 1970, month, day, time = 0 }: DayTime): number =>
    Date.UTC(year, month - 1, day) + time;

/** The other way round. */
export function dayTimeOf(clock: number): DayTime {
    const shown = new Date(clock);
    const [year, month, day] = [shown.getUTCFullYear(), shown.getUTCMonth() + 1, shown.getUTCDate()];
    return { year, month, day, time: clock - Date.UTC(year, month - 1, day), isUtc: false };
}

/** The moment at which the person's own clock shows what a `clock` in UTC shows then. */
export function ownMoment(clock: number): number {
    const shown = new Date(clock);
    const day = [shown.getUTCFullYear(), shown.getUTCMonth(), shown.getUTCDate()] as const;
    return new Date(...day, shown.getUTCHours(), shown.getUTCMinutes(), shown.getUTCSeconds()).getTime();
}

/** The name of a day of the week, by its number from 0 for Sunday. */
export const weekdayName = (weekday: number): string => named({ weekday: "long" }, new Date(2023, 0, 1 + weekday));

export const monthName = (month: number): string => named({ month: "long" }, new Date(2023, month - 1, 1));

/** "April 12", for a day that comes again each year. */
export const dayOfYear = ({ month, day }: DayTime): string =>
    // In 2000 there was a 29th of February.
    named({ month: "long", day: "numeric" }, new Date(2000, month - 1, day));

const named = (options: Intl.DateTimeFormatOptions, date: Date): string =>
    new Intl.DateTimeFormat(app.language, options).format(date);
