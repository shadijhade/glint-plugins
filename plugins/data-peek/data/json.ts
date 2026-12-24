// JSON is read only as far as it is needed. What is nested stays the text that it is in the file, to the last digit.

import { hexOf } from "./bytes.ts";
import type { Cell } from "./values.ts";

/** A member of an object or an element of an array, which has no name. */
export type Part = { readonly name: string; readonly json: string };

/**
 * What stands in an object or an array, each as the text that it is. The JSON has no spaces around it, and has been
 * checked before by `JSON.parse`.
 */
export function partsOf(json: string): Part[] {
    const parts: Part[] = [];
    const isObject = json[0] === "{";
    let at = skipSpace(json, 1);
    while (at < json.length - 1) {
        let name = "";
        if (isObject) {
            const end = endOfText(json, at);
            name = textFrom(json.slice(at, end));
            // Behind the colon.
            at = skipSpace(json, skipSpace(json, end) + 1);
        }
        const end = endOfValue(json, at);
        parts.push({ name, json: json.slice(at, end) });
        // Behind the comma.
        at = skipSpace(json, skipSpace(json, end) + 1);
    }
    return parts;
}

/** The value of a cell that is written as JSON. What is nested stays JSON. */
export function cellFrom(json: string): Cell {
    switch (json[0]) {
        case '"':
            return textFrom(json);
        case "{":
        case "[":
            return { json };
        case "t":
            return true;
        case "f":
            return false;
        case "n":
            return null;
        default:
            return /^-?\d+$/.test(json) ? BigInt(json) : realFrom(json);
    }
}

/** A value as JSON. Bytes are a text of two digits for each, as there is nothing better for them. */
export function jsonOf(cell: Cell): string {
    if (cell === null) return "null";
    if (typeof cell === "string") return JSON.stringify(cell);
    // JSON has no word for what is greater than all numbers, but this is read as such everywhere.
    if (typeof cell === "number") return Number.isFinite(cell) ? digitsOf(cell) : `${cell < 0 ? "-" : ""}9e999`;
    if (typeof cell !== "object") return String(cell);
    if (cell instanceof Uint8Array) return `"${hexOf(cell)}"`;
    // A number has to begin with a digit there: ".5" doesn't.
    return "json" in cell ? cell.json : cell.decimal.replace(/^(-?)\./, "$10.");
}

/** A value in JSON as the name of a member, which is always a text. */
export const asKey = (json: string): string => (json[0] === '"' ? json : JSON.stringify(json));

/** A number with decimals as it is written. It stays a text when a `number` would be written in another way: "1.50". */
export function realFrom(written: string): Cell {
    const number = Number(written);
    return digitsOf(number) === written ? number : { decimal: written };
}

/** A number in as few digits as say exactly which one it is. Without decimals it shows that it isn't whole: "3.0". */
export function digitsOf(number: number): string {
    const digits = String(number);
    return /^-?\d+$/.test(digits) ? `${digits}.0` : digits;
}

/** Where the value ends that begins at `at`. */
export function endOfValue(json: string, at: number): number {
    const first = json[at];
    if (first === '"') return endOfText(json, at);
    if (first !== "{" && first !== "[") {
        SCALAR.lastIndex = at;
        SCALAR.test(json);
        return SCALAR.lastIndex;
    }
    let depth = 0;
    BRACKET.lastIndex = at;
    for (let found = BRACKET.exec(json); found; found = BRACKET.exec(json)) {
        if (found[0] === '"') BRACKET.lastIndex = endOfText(json, found.index);
        else if (found[0] === "{" || found[0] === "[") depth += 1;
        else depth -= 1;
        if (depth === 0) return BRACKET.lastIndex;
    }
    return json.length;
}

const SCALAR = /[^\s,\]}]*/y;
const BRACKET = /["{}[\]]/g;
const SPACE = /[ \t\r\n]*/y;

export function skipSpace(json: string, at: number): number {
    if (json.charCodeAt(at) > 32) return at;
    SPACE.lastIndex = at;
    SPACE.test(json);
    return SPACE.lastIndex;
}

const TEXT_OR_SPACE = /["\s]/g;

/** JSON without the spaces and line breaks that stand between its parts. */
export function withoutSpaces(json: string): string {
    const kept: string[] = [];
    let from = 0;
    TEXT_OR_SPACE.lastIndex = 0;
    for (let found = TEXT_OR_SPACE.exec(json); found; found = TEXT_OR_SPACE.exec(json)) {
        if (found[0] === '"') {
            TEXT_OR_SPACE.lastIndex = endOfText(json, found.index);
            continue;
        }
        kept.push(json.slice(from, found.index));
        from = skipSpace(json, found.index);
        TEXT_OR_SPACE.lastIndex = from;
    }
    return kept.join("") + json.slice(from);
}

/** Where the text in quotes ends that begins at `at`. */
function endOfText(json: string, at: number): number {
    let end = json.indexOf('"', at + 1);
    while (end > 0 && isEscaped(json, end)) end = json.indexOf('"', end + 1);
    return end < 0 ? json.length : end + 1;
}

/** Whether an odd number of \ stands before this place. */
export function isEscaped(json: string, at: number): boolean {
    let before = at;
    while (json[before - 1] === "\\") before -= 1;
    return (at - before) % 2 === 1;
}

/** The text that is written in quotes. */
export function textFrom(json: string): string {
    // An escape such as \ud800 can stand for half a character, which no text holds here.
    return json.includes("\\") ? String(JSON.parse(json)).toWellFormed() : json.slice(1, -1);
}
