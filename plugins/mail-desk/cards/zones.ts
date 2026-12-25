// The time zones of a calendar: by the names that the world has for them, by the rules in the file, or by Windows' names.

import type { Component } from "./components.ts";
import { clockOf, type DayTime, dayTimeIn } from "./days.ts";
import { nthWeekday, type Rule, ruleIn } from "./rules.ts";
import { WINDOWS_ZONES } from "./windows-zones.ts";

/** Gives the moment at which a clock in the zone shows something. Both are in milliseconds since 1970. */
export type Zone = (clock: number) => number;

/**
 * Finds a zone by its name in a calendar with zones of its `own`, or nothing for one that nobody knows. Each is looked for
 * once, as that takes longer than all else about an event.
 */
export function zonesWith(own: ReadonlyMap<string, Zone>): (name: string) => Zone | undefined {
    const found = new Map<string, Zone | undefined>();
    return (name) => {
        if (!found.has(name)) found.set(name, zoneOf(name, own));
        return found.get(name);
    };
}

function zoneOf(name: string, own: ReadonlyMap<string, Zone>): Zone | undefined {
    // Some programs write a path before it: "/mozilla.org/20050126_1/Europe/Berlin".
    const parts = name.split("/");
    const known = [name, parts.slice(-2).join("/"), parts.slice(-3).join("/")].find(isKnown);
    if (known) return zoneNamed(known);
    const inWindows = WINDOWS_ZONES.get(name.replace(/ Standard Time/, ""));
    return own.get(name) ?? (inWindows ? zoneNamed(inWindows) : undefined);
}

function isKnown(name: string): boolean {
    try {
        return Boolean(Temporal.Instant.fromEpochMilliseconds(0).toZonedDateTimeISO(name));
    } catch {
        return false;
    }
}

const zoneNamed =
    (name: string): Zone =>
    (clock) => {
        const shown = Temporal.Instant.fromEpochMilliseconds(clock).toZonedDateTimeISO("UTC").toPlainDateTime();
        return shown.toZonedDateTime(name).epochMilliseconds;
    };

/** When the clocks of a zone are changed. */
interface Change {
    /** What they show at the first time. */
    readonly first: number;
    /** The same for any `year`, if a rule goes on from there. Once that has ended, it is always the last time. */
    readonly inYear?: (year: number) => number;
    /** How far they are ahead of UTC from then on, in milliseconds. */
    readonly offset: number;
}

/** A zone by its rules in the file. For those that somebody made in Outlook there is nothing else. */
export function zoneFrom({ components }: Component): Zone | undefined {
    const changes = components.flatMap(changesIn);
    if (changes.length === 0) return undefined;
    return (clock) => {
        const year = new Date(clock).getUTCFullYear();
        let last = { time: -Infinity, offset: changes[0].offset };
        for (const { first, inYear, offset } of changes) {
            for (const time of [first, inYear?.(year - 1) ?? first, inYear?.(year) ?? first]) {
                if (time >= first && time <= clock && time > last.time) last = { time, offset };
            }
        }
        return clock - last.offset;
    };
}

function changesIn({ lines }: Component): Change[] {
    const valueOf = (name: string): string => lines.find((line) => line.name === name)?.value ?? "";
    const [, sign, hours, minutes] = /^\s*([+-])(\d\d):?(\d\d)/.exec(valueOf("TZOFFSETTO")) ?? [];
    const begin = dayTimeIn(valueOf("DTSTART"));
    if (!sign || !begin) return [];
    const offset = (sign === "-" ? -1 : 1) * (Number(hours) * 60 + Number(minutes)) * 60_000;
    const rule = ruleIn(valueOf("RRULE"));
    const others = valueOf("RDATE")
        .split(",")
        .flatMap((value) => dayTimeIn(value) ?? []);
    return [
        { first: clockOf(begin), inYear: rule && yearlyBy(rule, begin), offset },
        ...others.map((shown) => ({ first: clockOf(shown), offset })),
    ];
}

const DAY = 86_400_000;

/** When the clocks are changed by a rule like "the first Sunday in April", at the time of day at which it began. */
function yearlyBy({ months, weekdays, until, count }: Rule, begin: DayTime): Change["inYear"] {
    const [[month], [weekday]] = [months, weekdays];
    if (!month || !weekday) return undefined;
    const inYear = (year: number) => nthWeekday(year, month, weekday) + (begin.time ?? 0);
    let last = count ? new Date(clockOf(begin)).getUTCFullYear() + count - 1 : Infinity;
    if (until) {
        // It is in UTC, and that is less than a day away from what the clocks show there.
        const end = clockOf(until) + DAY;
        const year = new Date(end).getUTCFullYear();
        last = inYear(year) <= end ? year : year - 1;
    }
    return (year) => inYear(Math.min(year, last));
}
