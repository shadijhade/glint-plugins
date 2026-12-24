// How SQL takes a value of one kind for another, as SQLite does it.

import { utf8From } from "../data/bytes.ts";
import type { Affinity, Collation } from "../data/table.ts";
import { type Cell, compare, type Plain, plain } from "../data/values.ts";

const LEAST = -(2n ** 63n);
const GREATEST = 2n ** 63n - 1n;

/** Whether it is a whole number for SQL, which has 64 bits for them. */
export const fitsInteger = (whole: bigint): boolean => whole >= LEAST && whole <= GREATEST;

const SPACE = String.raw`[ \t-\r]*`;
const DECIMAL = String.raw`[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?`;
const BEGINS_WITH_NUMBER = new RegExp(`^${SPACE}(${DECIMAL})`);
const BEGINS_WITH_WHOLE = new RegExp(String.raw`^${SPACE}([+-]?\d+)`);
const IS_NUMBER = new RegExp(`^${SPACE}${DECIMAL}${SPACE}$`);
const IS_WHOLE = new RegExp(String.raw`^${SPACE}[+-]?\d+${SPACE}$`);

/** The number that a value counts as. That of a text is the one it begins with, or else 0. */
export function numberOf(cell: Cell): bigint | number {
    const value = plain(cell);
    if (typeof value === "bigint" || typeof value === "number") return value;
    const written = BEGINS_WITH_NUMBER.exec(textOf(value))?.[1] ?? "0";
    const whole = /^[+-]?\d+$/.test(written) ? BigInt(written) : undefined;
    return whole !== undefined && fitsInteger(whole) ? whole : Number(written);
}

export const realOf = (cell: Cell): number => Number(numberOf(cell));

/** The whole number that a value counts as: what follows the point is cut off, and so is what goes beyond 64 bits. */
export function integerOf(cell: Cell): bigint {
    const value = plain(cell);
    if (typeof value === "bigint") return value;
    if (typeof value === "number") {
        if (value >= 2 ** 63) return GREATEST;
        return value <= -(2 ** 63) ? LEAST : BigInt(Math.trunc(value));
    }
    const whole = BigInt(BEGINS_WITH_WHOLE.exec(textOf(value))?.[1] ?? "0");
    if (whole > GREATEST) return GREATEST;
    return whole < LEAST ? LEAST : whole;
}

/** Whether a condition holds. It is `null` where nobody knows. */
export function isTrue(cell: Cell): boolean | null {
    if (cell === null) return null;
    return typeof cell === "bigint" ? cell !== 0n : realOf(cell) !== 0;
}

/** The text that a value counts as. That of nothing is empty. */
export function textOf(cell: Cell): string {
    if (typeof cell === "string") return cell;
    if (cell === null) return "";
    if (typeof cell === "object" && "decimal" in cell) return cell.decimal;
    const value = plain(cell);
    if (value instanceof Uint8Array) return utf8From(value);
    return typeof value === "number" ? realText(value) : String(value);
}

/** A number with 15 digits and a point, as SQLite writes it: 0.1 + 0.2 is "0.3", and 3 is "3.0". */
function realText(value: number): string {
    if (!Number.isFinite(value)) return value > 0 ? "Inf" : "-Inf";
    const [digits, power] = value.toExponential(14).split("e");
    const exponent = Number(power);
    if (exponent >= -4 && exponent < 15) return withPoint(value.toPrecision(15));
    const sign = exponent < 0 ? "-" : "+";
    return `${withPoint(digits)}e${sign}${String(Math.abs(exponent)).padStart(2, "0")}`;
}

/** Digits with a point and without the zeros at their end that say nothing. */
function withPoint(digits: string): string {
    const short = digits.includes(".") ? digits.replace(/0+$/, "") : `${digits}.`;
    return short.endsWith(".") ? `${short}0` : short;
}

/** The affinity of a type as it is declared in a database. */
export function affinityOf(type: string): Affinity {
    if (/int/i.test(type)) return "integer";
    if (/char|clob|text/i.test(type)) return "text";
    if (type === "" || /blob/i.test(type)) return "blob";
    return /real|floa|doub/i.test(type) ? "real" : "numeric";
}

export const isNumeric = (affinity: Affinity): boolean => !["none", "blob", "text"].includes(affinity);

/**
 * The affinity for both sides of a comparison: that of a column goes before an expression, and numbers before texts.
 */
export function sharedAffinity(first: Affinity, second: Affinity): Affinity {
    if (first === "none") return second;
    if (second === "none") return first;
    if (first === "boolean" || second === "boolean") return "boolean";
    return [first, second].find(isNumeric) ?? "blob";
}

/** What `CAST(cell AS …)` gives for a type with this affinity. */
export function cast(cell: Cell, affinity: Affinity): Cell {
    if (cell === null) return null;
    switch (affinity) {
        case "text":
            return textOf(cell);
        case "blob":
            return cell instanceof Uint8Array ? cell : new TextEncoder().encode(textOf(cell));
        case "integer":
            return integerOf(cell);
        case "real":
            return realOf(cell);
        default:
            return typeof plain(cell) === "number" ? cell : wholeIfItIs(numberOf(cell));
    }
}

/** A number as a whole one if it has no decimals: a text such as "12.0" is 12 in a column for numbers. */
function wholeIfItIs(number: bigint | number): bigint | number {
    return Number.isInteger(number) && Math.abs(Number(number)) < 2 ** 63 ? BigInt(number) : number;
}

/** What a column with this affinity makes of a value to keep it: a number of the text '5', or a text of the number. */
export function kept(cell: Cell, affinity: Affinity): Cell {
    if (cell === null || cell instanceof Uint8Array) return cell;
    if (affinity === "text") return textOf(cell);
    const value = plain(cell);
    if (!isNumeric(affinity) || (typeof value === "string" && !IS_NUMBER.test(value))) return cell;
    const number = numberOf(value);
    return affinity === "real" ? Number(number) : wholeIfItIs(number);
}

/** How two values are compared: by the types of their columns, and by a collation. */
export type Comparing = { readonly affinity: Affinity; readonly collation: Collation };

/** Turns values into what is compared of them, so that those that are equal for SQL are equal. */
export function converter({ affinity, collation }: Comparing): (cell: Cell) => Plain {
    const collate = COLLATIONS[collation];
    if (affinity === "text") {
        return (cell) => (cell === null || cell instanceof Uint8Array ? cell : collate(textOf(cell)));
    }
    const isBoolean = affinity === "boolean";
    const wantsNumber = isNumeric(affinity);
    return (cell) => {
        const value = plain(cell);
        if (typeof value !== "string") return value;
        if (affinity === "long" && IS_WHOLE.test(value)) return BigInt(value);
        if (wantsNumber && IS_NUMBER.test(value)) return numberOf(value);
        if (isBoolean && /^(true|false)$/i.test(value)) return value.toLowerCase() === "true" ? 1n : 0n;
        return collate(value);
    };
}

const COLLATIONS: Record<Collation, (text: string) => string> = {
    BINARY: (text) => text,
    // Only the letters from A to Z, as in SQLite.
    NOCASE: (text) => text.replace(/[A-Z]+/g, (letters) => letters.toLowerCase()),
    RTRIM: (text) => text.replace(/ +$/, ""),
};

/** The order of two values in such a comparison, or `null` where one is missing. */
export function comparer(comparing: Comparing): (first: Cell, second: Cell) => number | null {
    const convert = converter(comparing);
    return (first, second) => {
        const a = convert(first);
        const b = convert(second);
        return a === null || b === null ? null : compare(a, b);
    };
}
