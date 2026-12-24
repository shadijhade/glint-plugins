// Dates and times. Files count them from the beginning of 1970, and here they are texts, which sort as they should.

import { broken } from "./broken.ts";
import type { Cell } from "./values.ts";

const DAY = 86_400;

/** A unit of time, and how many of it are in a second. */
export type Unit = { readonly name: string; readonly perSecond: number };

const UNITS: readonly Unit[] = [
    { name: "s", perSecond: 1 },
    { name: "ms", perSecond: 1e3 },
    { name: "µs", perSecond: 1e6 },
    { name: "ns", perSecond: 1e9 },
];

/** The unit with this number. Parquet and Arrow have the same numbers for them. */
export function unitOf(number: number): Unit {
    if (number in UNITS) return UNITS[number];
    throw broken();
}

/** The date so many days after the first one of 1970: "2026-10-01". */
export function dateOf(days: number): Cell {
    const date = new Date(days * DAY * 1000);
    // Some programs write a number that is no date for "always" and "never".
    return Number.isNaN(date.getTime()) ? BigInt(days) : date.toISOString().slice(0, -"T00:00:00.000Z".length);
}

/** The time of the day: "12:34:56.789". There are so many units in a second. */
export function timeOf(units: number, perSecond: number): string {
    const seconds = Math.floor(units / perSecond);
    const rest = units % perSecond;
    const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
    const time = parts.map((part) => String(part).padStart(2, "0")).join(":");
    return rest ? `${time}.${fractionOf(rest, perSecond)}` : time;
}

/** Date and time: "2026-10-01 12:34:56.789". */
export function momentOf(units: bigint, perSecond: number): Cell {
    const perDay = BigInt(perSecond) * BigInt(DAY);
    const rest = ((units % perDay) + perDay) % perDay;
    const date = dateOf(Number((units - rest) / perDay));
    return typeof date === "string" ? `${date} ${timeOf(Number(rest), perSecond)}` : units;
}

/** A length of time as ISO 8601 writes it: "P1M2DT3.5S" is a month, two days and three and a half seconds. */
export function spanOf(months: number, days: number, units: bigint, perSecond: number): string {
    const seconds = units / BigInt(perSecond);
    const rest = Number(units % BigInt(perSecond));
    const sign = units < 0n && seconds === 0n ? "-" : "";
    const fraction = rest ? `.${fractionOf(Math.abs(rest), perSecond)}` : "";
    const date = `${months ? `${months}M` : ""}${days ? `${days}D` : ""}`;
    return units === 0n && date ? `P${date}` : `P${date}T${sign}${seconds}${fraction}S`;
}

/** The digits behind the point, without the zeros at their end. */
function fractionOf(rest: number, perSecond: number): string {
    const digits = String(perSecond).length - 1;
    return String(rest).padStart(digits, "0").replace(/0+$/, "");
}
