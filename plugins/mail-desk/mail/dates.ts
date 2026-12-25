// The moments in the head of a mail, in all the shapes that programs have written them in since 1982.

/** When something was sent. */
export interface Sent {
    /** In milliseconds since 1970. */
    readonly time: number;
    /** How many minutes the sender's clock was ahead of UTC, if that is known. */
    readonly offset?: number;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Zones that are written by a name, in minutes ahead of UTC. The newer rules have numbers for all of them. */
const ZONES = new Map(
    Object.entries({
        Z: 0,
        UT: 0,
        UTC: 0,
        GMT: 0,
        WET: 0,
        BST: 60,
        CET: 60,
        MET: 60,
        MEZ: 60,
        WEST: 60,
        CEST: 120,
        MEST: 120,
        MESZ: 120,
        EET: 120,
        SAST: 120,
        EEST: 180,
        MSK: 180,
        IST: 330,
        HKT: 480,
        SGT: 480,
        AWST: 480,
        JST: 540,
        KST: 540,
        AEST: 600,
        AEDT: 660,
        NZST: 720,
        NZDT: 780,
        AKST: -540,
        AKDT: -480,
        HST: -600,
        PST: -480,
        PDT: -420,
        MST: -420,
        MDT: -360,
        CST: -360,
        CDT: -300,
        EST: -300,
        EDT: -240,
    }),
);

interface Day {
    readonly year: number;
    readonly month: number;
    readonly day: number;
}

/** No date is as long as this. What is longer isn't looked at. */
const LONGEST = 100;

/**
 * The moment that a field names: "Thu, 24 Dec 2026 10:11:12 +0100 (CET)", "Thu Dec 24 10:11:12 2026", "24 Dec 26 10:11
 * EST" or "2026-12-24T10:11:12Z". Without a zone it is taken for UTC.
 */
export function momentIn(field: string): Sent | undefined {
    // Some programs write dots into a date, and others into a time: "2026.12.24 10:11:12" and "24 Dec 2026 10.11.12".
    const text = field.slice(0, LONGEST).replace(/(\d{4})\.(\d{1,2})\.(\d{1,2})/, "$1-$2-$3");
    const [clock, hour, minute, second = "0", half] =
        /(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?:[.,]\d+)?\s*([ap]m\b)?/i.exec(text) ?? [];
    const at = clock ? text.indexOf(clock) : text.length;
    const day = dayIn(`${text.slice(0, at)} ${clock ? yearBehind(text.slice(at + clock.length)) : ""}`);
    if (!day) return undefined;
    const hours = (Number(hour ?? 0) % (half ? 12 : 24)) + (/pm/i.test(half ?? "") ? 12 : 0);
    const local = Date.UTC(day.year, day.month - 1, day.day, hours, Number(minute ?? 0), Number(second));
    const offset = clock ? zoneIn(text.slice(at + clock.length)) : undefined;
    const time = local - (offset ?? 0) * 60_000;
    // Too many days for a month lead into the next one.
    return new Date(local).getUTCDate() === day.day ? { time, offset } : undefined;
}

/** The year that stands behind the time, as in "Thu Dec 24 10:11:12 CET 2026". */
const yearBehind = (text: string): string => /(?:^|\s)((?:19|20)\d{2})(?!\d)/.exec(text)?.[1] ?? "";

/** The day in one of the orders that mail has them in: "24 Dec 2026", "24-Dec-26", "December 24, 2026", "2026-12-24". */
function dayIn(text: string): Day | undefined {
    const [, isoYear, isoMonth, isoDay] = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(text) ?? [];
    if (isoYear) return checked(Number(isoYear), Number(isoMonth), Number(isoDay));
    const [, first, word, last] = /(\d{1,2})[\s.-]+([a-z]{3})[a-z]*[\s.,-]+(\d{2,4})(?!\d)/i.exec(text) ?? [];
    if (word) return checked(wholeYear(last), monthOf(word), Number(first));
    const [, month, day, year] = /\b([a-z]{3})[a-z]*\.?\s+(\d{1,2})\s*,?\s+(\d{4})(?!\d)/i.exec(text) ?? [];
    return month ? checked(Number(year), monthOf(month), Number(day)) : undefined;
}

const monthOf = (word: string): number => MONTHS.indexOf(word.toLowerCase()) + 1;

/** By RFC 5322, years of two digits are from 1950 to 2049, and those of three are counted from 1900. */
function wholeYear(digits: string): number {
    const year = Number(digits);
    if (digits.length > 3) return year;
    return year + (digits.length === 2 && year < 50 ? 2000 : 1900);
}

const checked = (year: number, month: number, day: number): Day | undefined =>
    month >= 1 && month <= 12 && day >= 1 && day <= 31 && year >= 1900 ? { year, month, day } : undefined;

/** The zone behind the time, by its number or else by its name. "-0000" says that it isn't known. */
function zoneIn(text: string): number | undefined {
    const [, sign, hours, minutes = "0"] = /(?:^|\s|GMT|UTC)([+-])(\d{2}):?(\d{2})?(?!\d)/.exec(text) ?? [];
    const offset = Number(hours) * 60 + Number(minutes);
    if (sign) return sign === "+" ? offset : -offset || undefined;
    const [, name] = /^[\s(]*([A-Z]{1,4})\b/.exec(text) ?? [];
    return name ? ZONES.get(name) : undefined;
}
