// How the values of a table look on a page.

import type { Value } from "glint";
import { hexOf } from "../data/bytes.ts";
import type { Cell, Row } from "../data/values.ts";

/** The most columns that a table on a page can have. */
export const MOST_COLUMNS = 100;

/** The most letters that a page has of one value, and of all values together. */
const MOST_OF_ONE = 10_000;
const MOST_OF_ALL = 1_500_000;

/** Bytes are shown as digits if there are no more of them. */
const MOST_BYTES = 32;

/** So many digits are safe in the numbers that Glint has. */
const MOST_DIGITS = 15;

type Numeric = bigint | number | { readonly decimal: string };

/** A value as a page keeps it: what is nested is a text, a long text is cut, and many bytes are only counted. */
export type Kept = null | boolean | string | Numeric | { readonly size: number };

export function keptOf(cell: Cell): Kept {
    if (typeof cell === "string") return shortened(cell, MOST_OF_ONE);
    if (cell instanceof Uint8Array) return cell.length > MOST_BYTES ? { size: cell.length } : hexOf(cell);
    if (typeof cell !== "object" || cell === null) return cell;
    return "json" in cell ? shortened(cell.json, MOST_OF_ONE) : cell;
}

/** The beginning of a text. Half a character at its end would make the page unreadable for Glint. */
export const shortened = (text: string, most: number): string =>
    text.length > most ? `${text.slice(0, most).toWellFormed()}…` : text;

/** Keeps the first rows of a table for a page. `before` has what stands in them before the columns that come now. */
export function keeperOf(most: number, before?: readonly Kept[][]) {
    const rows: Kept[][] = [];
    const end = Math.min(most, before?.length ?? most);
    let letters = 0;
    return {
        rows,
        /** Keeps the rows of a piece while there is room, and says whether there is room for more. */
        add(piece: readonly Row[]): boolean {
            for (const row of piece) {
                if (rows.length === end || letters > MOST_OF_ALL) return false;
                const kept = [...(before?.[rows.length] ?? []), ...row.slice(0, MOST_COLUMNS).map(keptOf)];
                for (const value of kept) letters += typeof value === "string" ? value.length : MOST_DIGITS;
                rows.push(kept);
            }
            return true;
        },
    };
}

/** How the values of a column are shown. */
export type Style = {
    /** Numbers stand under one another, if a column has nothing else. */
    readonly kind?: "number";
    /** Whether its numbers only name something, as years do. They have no groups of digits then. */
    readonly areNames: boolean;
    readonly valueOf: (value: Kept) => Value;
};

/** What the names of columns end in whose numbers count nothing, such as `customer_id` and `ZipCode`. */
const NAMING = new Set("id ids rowid uid pid key code nr no num number zip postcode plz year jahr".split(" "));

/** How a column with these values is shown. */
export function styleOf(name: string, values: readonly Kept[]): Style {
    const known = values.filter((value) => value !== null);
    const lastWord = name.match(/\p{Lu}?\p{Ll}+|\p{Lu}+/gu)?.at(-1) ?? "";
    const areNames = NAMING.has(lastWord.toLowerCase()) || known.every(isLikeYear);
    return {
        kind: known.length > 0 && known.every(isNumeric) ? "number" : undefined,
        areNames,
        valueOf: (value) => (isNumeric(value) ? (areNames ? digitsOf(value) : numberOf(value)) : value),
    };
}

const isNumeric = (value: Kept): value is Numeric =>
    typeof value === "number" || typeof value === "bigint" || (Object(value) === value && "decimal" in Object(value));

function isLikeYear(value: Kept): boolean {
    const number = isNumeric(value) ? Number(digitsOf(value)) : NaN;
    return Number.isInteger(number) && number >= 1800 && number <= 2200;
}

const digitsOf = (number: Numeric): string => (typeof number === "object" ? number.decimal : String(number));

/** A number that Glint writes for the person, or its digits if it is too large or too exact for that. */
function numberOf(number: Numeric): Value {
    const digits = digitsOf(number);
    const isSafe = typeof number === "number" || digits.replace(/\D/g, "").length <= MOST_DIGITS;
    return isSafe && Number.isFinite(Number(digits)) ? Number(digits) : digits;
}
