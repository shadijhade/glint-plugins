// SQL's functions of dates and times. A moment is in milliseconds since 1970, and in UTC if nothing else is said.

import type { Cell } from "../data/values.ts";
import { converter, textOf } from "./numbers.ts";
import { type Scalar, taking } from "./scalar.ts";

const DAY = 86_400_000;

/** 1970 in days since noon on 24 November 4714 BC, from which SQLite counts. */
const DAYS_BEFORE_1970 = 2_440_587.5;

/** The last moment of the year 9999. SQLite goes no further. */
const LAST = Date.UTC(10_000, 0, 1) - 1;
const FIRST = Date.UTC(2000, 0, 1) - 730_485 * DAY;

/**
 * A moment with its date. `number` is what was given instead of a text, for as long as its meaning is open, and `zone`
 * is where its time is from, if somebody has said it.
 */
type Moment = { ms: number; number?: number; zone?: "utc" | "localtime"; withParts: boolean };

/** The moment that a function is given: a date and time, a number of days or "now", and what is changed of that. */
function momentOf([from = "now", ...changes]: Cell[]): Moment | null {
    if (from === null) return null;
    const moment = readMoment(from);
    if (!moment) return null;
    for (const change of changes) {
        if (change === null || !applies(textOf(change).trim().toLowerCase(), moment)) return null;
    }
    const isKnown = moment.ms >= FIRST && moment.ms <= LAST;
    return isKnown ? moment : null;
}

const numeric = converter({ affinity: "numeric", collation: "BINARY" });

function readMoment(from: Cell): Moment | undefined {
    const value = numeric(from);
    if (typeof value === "bigint" || typeof value === "number") {
        const number = Number(value);
        return { ms: Math.round((number - DAYS_BEFORE_1970) * DAY), number, withParts: false };
    }
    const text = textOf(value).trim();
    return text.toLowerCase() === "now" ? { ms: Date.now(), zone: "utc", withParts: false } : readText(text);
}

const DATE = /^(\d{4})-(\d\d)-(\d\d)(?:[ T]+(?=\d)|$)/i;
const TIME = /^(\d\d):(\d\d)(?::(\d\d)(\.\d+)?)?\s*(Z|([+-])(\d\d):(\d\d))?$/i;

function readText(text: string): Moment | undefined {
    const [written = "", ...date] = DATE.exec(text) ?? [];
    const [year, month, day] = date.length ? date.map(Number) : [2000, 1, 1];
    const rest = text.slice(written.length);
    const time = TIME.exec(rest);
    if (!time && (rest !== "" || !date.length)) return undefined;

    const [, hours = "0", minutes = "0", seconds = "0", fraction = "0", zone, ...ofZone] = time ?? [];
    const [sign, hoursAhead = "0", minutesAhead = "0"] = ofZone;
    if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
    if (Number(hours) > 24 || Number(minutes) > 59 || Number(seconds) >= 60) return undefined;
    const ahead = (Number(hoursAhead) * 60 + Number(minutesAhead)) * (sign === "-" ? -1 : 1);
    const ofDay = ((Number(hours) * 60 + Number(minutes) - ahead) * 60 + Number(seconds)) * 1000;
    // The end of a second isn't rounded up: 23:59:59.9999 is still on the same day.
    const thousandths = Math.round(Math.min(Number(fraction), 0.999) * 1000);
    const ms = dayAt(year, month - 1, day) + ofDay + thousandths;
    return { ms, zone: zone ? "utc" : undefined, withParts: false };
}

/** When a day begins. `Date.UTC` would take the year 24 for 1924. */
function dayAt(year: number, month: number, day: number): number {
    return new Date(0).setUTCFullYear(year, month, day);
}

const STEP = /^([+-]?\d+(?:\.\d+)?)\s*(second|minute|hour|day|month|year)s?$/;
const CLOCK = /^([+-])(\d\d):(\d\d)(?::(\d\d(?:\.\d+)?))?$/;

const LENGTHS: Record<string, number> = { second: 1000, minute: 60_000, hour: 3_600_000, day: DAY };

/** Changes the moment as a text says, such as "+1 month" or "start of year". Says whether it has understood that. */
function applies(change: string, moment: Moment): boolean {
    const { number } = moment;
    moment.number = undefined;
    const date = new Date(moment.ms);
    const [year, month, day] = [date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()];
    switch (change) {
        case "start of day":
            moment.ms = dayAt(year, month, day);
            return true;
        case "start of month":
            moment.ms = dayAt(year, month, 1);
            return true;
        case "start of year":
            moment.ms = dayAt(year, 0, 1);
            return true;
        case "localtime":
            if (moment.zone !== change) moment.ms -= date.getTimezoneOffset() * 60_000;
            moment.zone = change;
            return true;
        case "utc":
            if (moment.zone !== change) moment.ms += offsetHere(moment.ms) * 60_000;
            moment.zone = change;
            return true;
        case "subsec":
        case "subsecond":
            moment.withParts = true;
            return true;
        case "unixepoch":
        case "auto":
        case "julianday":
            return number !== undefined && reads(number, change, moment);
        default:
            return moves(change, moment, date) || toWeekday(change, moment, date);
    }
}

/** By how many minutes UTC is ahead when it is this time here. */
const offsetHere = (ms: number) => new Date(ms + new Date(ms).getTimezoneOffset() * 60_000).getTimezoneOffset();

/** Takes a number for seconds since 1970 or for days. With "auto", small ones are days. */
function reads(number: number, as: "unixepoch" | "auto" | "julianday", moment: Moment): boolean {
    const areDays = as === "julianday" || (as === "auto" && number >= 0 && number < 5_373_484.5);
    if (!areDays) moment.ms = Math.round(number * 1000);
    return true;
}

/** Goes on or back in time: by "-3 days", or by "+02:30". */
function moves(change: string, moment: Moment, date: Date): boolean {
    const clock = CLOCK.exec(change);
    if (clock) {
        const [, sign, hours, minutes, seconds = "0"] = clock;
        const by = ((Number(hours) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1000;
        moment.ms += sign === "-" ? -by : by;
        return true;
    }
    const step = STEP.exec(change);
    if (!step) return false;
    const by = Number(step[1]);
    const length = LENGTHS[step[2]];
    if (length) {
        moment.ms += Math.round(by * length);
        return true;
    }
    const isYear = step[2] === "year";
    const months = date.getUTCMonth() + Math.trunc(by) * (isYear ? 12 : 1);
    // 31 January and a month is 2 or 3 March, as in SQLite. A part of a month has 30 days to go by.
    const day = dayAt(date.getUTCFullYear(), months, date.getUTCDate());
    moment.ms = day + (moment.ms - dayAt(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    moment.ms += Math.round((by % 1) * (isYear ? 365 : 30) * DAY);
    return true;
}

/** Goes on to the next Sunday, which is "weekday 0", or to another day of the week. */
function toWeekday(change: string, moment: Moment, date: Date): boolean {
    const weekday = /^weekday ([0-6])$/.exec(change)?.[1];
    if (weekday === undefined) return false;
    moment.ms += ((Number(weekday) - date.getUTCDay() + 7) % 7) * DAY;
    return true;
}

const two = (number: number) => String(number).padStart(2, "0");
const spaced = (number: number) => String(number).padStart(2);

const dateOf = (date: Date) => date.toISOString().slice(0, 10);
const timeOf = (date: Date) => date.toISOString().slice(11, 19);
const daysOf = (date: Date) => date.getTime() / DAY + DAYS_BEFORE_1970;

/** How many days have gone by in the year. */
const dayOfYear = (date: Date) => Math.floor((date.getTime() - dayAt(date.getUTCFullYear(), 0, 1)) / DAY);

/** The day of the week, from Monday as 0 on. */
const fromMonday = (date: Date) => (date.getUTCDay() + 6) % 7;

/** The Thursday of the same week: a week belongs to the year that this day is in. */
const thursdayOf = (date: Date) => new Date(date.getTime() + (3 - fromMonday(date)) * DAY);

const hourOf12 = (date: Date) => date.getUTCHours() % 12 || 12;

/** What strftime writes for the letters behind a %. */
const LETTERS: Record<string, (date: Date) => string> = {
    d: (date) => two(date.getUTCDate()),
    e: (date) => spaced(date.getUTCDate()),
    f: (date) => date.toISOString().slice(17, 23),
    F: dateOf,
    G: (date) => String(thursdayOf(date).getUTCFullYear()).padStart(4, "0"),
    g: (date) => two(thursdayOf(date).getUTCFullYear() % 100),
    H: (date) => two(date.getUTCHours()),
    I: (date) => two(hourOf12(date)),
    j: (date) => String(dayOfYear(date) + 1).padStart(3, "0"),
    J: (date) => String(daysOf(date)),
    k: (date) => spaced(date.getUTCHours()),
    l: (date) => spaced(hourOf12(date)),
    m: (date) => two(date.getUTCMonth() + 1),
    M: (date) => two(date.getUTCMinutes()),
    p: (date) => (date.getUTCHours() < 12 ? "AM" : "PM"),
    P: (date) => (date.getUTCHours() < 12 ? "am" : "pm"),
    R: (date) => timeOf(date).slice(0, 5),
    s: (date) => String(Math.floor(date.getTime() / 1000)),
    S: (date) => two(date.getUTCSeconds()),
    T: timeOf,
    u: (date) => String(fromMonday(date) + 1),
    U: (date) => two(Math.floor((dayOfYear(date) - date.getUTCDay() + 7) / 7)),
    V: (date) => two(Math.floor(dayOfYear(thursdayOf(date)) / 7) + 1),
    w: (date) => String(date.getUTCDay()),
    W: (date) => two(Math.floor((dayOfYear(date) - fromMonday(date) + 7) / 7)),
    Y: (date) => String(date.getUTCFullYear()).padStart(4, "0"),
    "%": () => "%",
};

function strftime([format, ...values]: Cell[]): Cell {
    const moment = momentOf(values);
    if (format === null || !moment) return null;
    const date = new Date(moment.ms);
    const text = textOf(format);
    const letters = [...text.matchAll(/%(.?)/gs)].map(([, letter]) => letter);
    if (!letters.every((letter) => letter in LETTERS)) return null;
    return text.replace(/%(.)/gs, (_, letter: string) => LETTERS[letter](date));
}

/** A function that gives what `say` says of the moment. */
const ofMoment = (say: (date: Date, withParts: boolean) => Cell): Scalar =>
    taking(0, Infinity, (values) => {
        const moment = momentOf(values);
        return moment && say(new Date(moment.ms), moment.withParts);
    });

const timeWithParts = (date: Date, withParts: boolean) => (withParts ? date.toISOString().slice(11, 23) : timeOf(date));

export const DATES: Record<string, Scalar> = {
    date: ofMoment(dateOf),
    time: ofMoment(timeWithParts),
    datetime: ofMoment((date, withParts) => `${dateOf(date)} ${timeWithParts(date, withParts)}`),
    julianday: ofMoment(daysOf),
    unixepoch: ofMoment((date, withParts) =>
        withParts ? date.getTime() / 1000 : BigInt(Math.floor(date.getTime() / 1000)),
    ),
    strftime: taking(1, Infinity, strftime),
};
