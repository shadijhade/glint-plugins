// How something comes again and again: "FREQ=MONTHLY;BYDAY=2TU;COUNT=10" (RFC 5545, 3.3.10).

import { format } from "glint";
import { say } from "../words.ts";
import { clockOf, type DayTime, dayOfYear, dayTimeIn, monthName, ownMoment, weekdayName } from "./days.ts";

/** A day of the week, and which one of them in a month: 2 for the second one, and -1 for the last. 0 means each. */
interface Weekday {
    readonly nth: number;
    readonly weekday: number;
}

export interface Rule {
    /** "WEEKLY", and the like. */
    readonly each: string;
    /** 2 is for every second week. */
    readonly interval: number;
    readonly weekdays: readonly Weekday[];
    /** -1 is the last day of a month. */
    readonly monthDays: readonly number[];
    readonly months: readonly number[];
    readonly count?: number;
    readonly until?: DayTime;
}

const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

export function ruleIn(value: string): Rule | undefined {
    const parts = new Map<string, string>();
    for (const part of value.toUpperCase().split(";")) {
        const [name, value = ""] = part.split("=", 2);
        parts.set(name, value);
    }
    const numbers = (name: string) => (parts.get(name)?.split(",") ?? []).map(Number).filter((number) => number);
    const each = parts.get("FREQ");
    if (!each) return undefined;
    const [position = 0] = numbers("BYSETPOS");
    const weekdays = (parts.get("BYDAY")?.split(",") ?? []).flatMap((part) => {
        const [, nth, name] = /^\s*([+-]?\d{0,2})(\w\w)\s*$/.exec(part) ?? [];
        const weekday = WEEKDAYS.indexOf(name);
        return weekday < 0 ? [] : [{ nth: Number(nth) || position, weekday }];
    });
    return {
        each,
        interval: numbers("INTERVAL")[0] ?? 1,
        weekdays,
        monthDays: numbers("BYMONTHDAY"),
        months: numbers("BYMONTH").filter((month) => month >= 1 && month <= 12),
        count: numbers("COUNT")[0],
        until: dayTimeIn(parts.get("UNTIL") ?? ""),
    };
}

/** The day of a month that is the first or the last one of its kind there, as a clock in UTC has its start. */
export function nthWeekday(year: number, month: number, { nth, weekday }: Weekday): number {
    // From the first day of the month on, or for the last one back from the day before the next month.
    const edge = new Date(Date.UTC(year, nth < 0 ? month : month - 1, nth < 0 ? 0 : 1));
    const away = (weekday - edge.getUTCDay() + (nth < 0 ? -7 : 7)) % 7;
    return edge.setUTCDate(edge.getUTCDate() + away + 7 * (nth < 0 ? nth + 1 : Math.max(nth, 1) - 1));
}

/** The rule in words, for something that `begin`s then. */
export function inWords(rule: Rule, begin: DayTime | undefined): [string, string][] {
    const { weekdays, monthDays, months, count, until } = rule;
    const onDays = [...weekdays.map(weekdayInWords), ...monthDays.map(monthDayInWords)];
    const usual = begin && onDays.length === 0 ? usualDay(rule, begin) : "";
    return [
        [say("Repeats"), eachInWords(rule)],
        [say("On"), format.list(onDays) || usual],
        [say("In"), format.list(months.map(monthName))],
        [say("Times"), count ? format.number(count) : ""],
        [say("Until"), until ? lastDay(until) : ""],
    ];
}

function lastDay(until: DayTime): string {
    const clock = clockOf(until);
    return format.date(until.isUtc ? clock : ownMoment(clock), { time: false });
}

/** On which day it is if the rule doesn't say it. */
function usualDay({ each, months }: Rule, begin: DayTime): string {
    if (each === "WEEKLY") return weekdayName(new Date(clockOf(begin)).getUTCDay());
    if (each === "MONTHLY") return monthDayInWords(begin.day);
    return each === "YEARLY" && months.length === 0 ? dayOfYear(begin) : "";
}

function eachInWords({ each, interval: n }: Rule): string {
    switch (each) {
        case "DAILY":
            return n > 1 ? say("Every {n} days", { n }) : say("Every day");
        case "WEEKLY":
            return n > 1 ? say("Every {n} weeks", { n }) : say("Every week");
        case "MONTHLY":
            return n > 1 ? say("Every {n} months", { n }) : say("Every month");
        case "YEARLY":
            return n > 1 ? say("Every {n} years", { n }) : say("Every year");
        default:
            return say("Several times a day");
    }
}

function weekdayInWords({ nth, weekday }: Weekday): string {
    const day = weekdayName(weekday);
    switch (nth) {
        case 0:
            return day;
        case 1:
            return say("the first {weekday}", { weekday: day });
        case 2:
            return say("the second {weekday}", { weekday: day });
        case 3:
            return say("the third {weekday}", { weekday: day });
        case 4:
            return say("the fourth {weekday}", { weekday: day });
        case -1:
            return say("the last {weekday}", { weekday: day });
        default:
            return say("{weekday} number {n}", { weekday: day, n: nth });
    }
}

function monthDayInWords(day: number): string {
    if (day > 0) return say("day {n} of the month", { n: day });
    return day === -1 ? say("the last day of the month") : say("{n} days before the end of the month", { n: -1 - day });
}
