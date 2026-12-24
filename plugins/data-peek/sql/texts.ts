// SQL's functions of texts. They count whole characters, and not the halves that some have in JavaScript.

import { bytesFromHex, hexOf } from "../data/bytes.ts";
import type { Cell } from "../data/values.ts";
import { integerOf, textOf } from "./numbers.ts";
import { globbing, likeness } from "./patterns.ts";
import { written } from "./printf.ts";
import { ofKnown, type Scalar, taking } from "./scalar.ts";

const HALVES = /[\ud800-\udfff]/;

const lengthOf = (text: string): number => (HALVES.test(text) ? [...text].length : text.length);

/** A part of a text or of bytes. The first place is 1, and -1 is the last one. */
function substring([value, start, length]: Cell[]): Cell {
    const whole = value instanceof Uint8Array ? value : textOf(value);
    const characters = typeof whole === "string" && HALVES.test(whole) ? [...whole] : undefined;
    const size = characters?.length ?? whole.length;

    const from = Number(integerOf(start));
    const first = from < 0 ? size + from + 1 : from;
    const count = length === undefined ? Infinity : Number(integerOf(length));
    // What is less than nothing goes to the left from there.
    const begin = Math.max(1, count < 0 ? first + count : first) - 1;
    const end = Math.max(begin, (count < 0 ? first : first + count) - 1);
    return characters ? characters.slice(begin, end).join("") : whole.slice(begin, end);
}

function placeOf([where, what]: Cell[]): Cell {
    if (where instanceof Uint8Array && what instanceof Uint8Array) return BigInt(placeOfBytes(where, what) + 1);
    const text = textOf(where);
    const at = text.indexOf(textOf(what));
    return BigInt(at < 0 ? 0 : lengthOf(text.slice(0, at)) + 1);
}

function placeOfBytes(where: Uint8Array, what: Uint8Array): number {
    for (let at = 0; at + what.length <= where.length; at += 1) {
        if (what.every((byte, index) => where[at + index] === byte)) return at;
    }
    return -1;
}

/** Takes characters away from the ends of a text: spaces, unless others are given. */
const trimming = (atStart: boolean, atEnd: boolean): Scalar =>
    ofKnown(1, 2, ([value, given = " "]) => {
        const characters = [...textOf(value)];
        const unwanted = [...textOf(given)];
        let from = 0;
        let to = characters.length;
        while (atStart && from < to && unwanted.includes(characters[from])) from += 1;
        while (atEnd && to > from && unwanted.includes(characters[to - 1])) to -= 1;
        return characters.slice(from, to).join("");
    });

function replace([value, from, to]: Cell[]): Cell {
    const [text, old] = [textOf(value), textOf(from)];
    return old === "" ? text : text.split(old).join(textOf(to));
}

function join([separator, ...values]: Cell[]): Cell {
    if (separator === null) return null;
    return values
        .filter((value) => value !== null)
        .map(textOf)
        .join(textOf(separator));
}

function charactersOf(values: Cell[]): Cell {
    const codes = values.map((value) => Number(integerOf(value)));
    const isCharacter = (code: number) => code >= 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff);
    return String.fromCodePoint(...codes.map((code) => (isCharacter(code) ? code : 0xfffd)));
}

const bytesOf = (value: Cell): Uint8Array =>
    value instanceof Uint8Array ? value : new TextEncoder().encode(textOf(value));

function fromHex([value]: Cell[]): Cell {
    const digits = textOf(value);
    return /^(?:[0-9a-f]{2})*$/i.test(digits) ? bytesFromHex(digits) : null;
}

function isLike([pattern, text, escape]: Cell[]): Cell {
    const fits = likeness(textOf(pattern), escape === undefined ? undefined : textOf(escape));
    return fits(textOf(text)) ? 1n : 0n;
}

/** How long a text is, or how many bytes there are. */
const size = ([value]: Cell[]) => BigInt(value instanceof Uint8Array ? value.length : lengthOf(textOf(value)));

export const TEXTS: Record<string, Scalar> = {
    length: ofKnown(1, 1, size),
    octet_length: ofKnown(1, 1, ([value]) => BigInt(bytesOf(value).length)),
    // SQLite itself changes only the letters from A to Z. That would leave the names of people and places half done.
    lower: ofKnown(1, 1, ([value]) => textOf(value).toLowerCase()),
    upper: ofKnown(1, 1, ([value]) => textOf(value).toUpperCase()),
    trim: trimming(true, true),
    ltrim: trimming(true, false),
    rtrim: trimming(false, true),
    substr: ofKnown(2, 3, substring),
    substring: ofKnown(2, 3, substring),
    instr: ofKnown(2, 2, placeOf),
    replace: ofKnown(3, 3, replace),
    concat: taking(1, Infinity, (values) => join(["", ...values])),
    concat_ws: taking(2, Infinity, join),
    char: taking(0, Infinity, charactersOf),
    unicode: ofKnown(1, 1, ([value]) => {
        const code = textOf(value).codePointAt(0);
        return code ? BigInt(code) : null;
    }),
    hex: taking(1, 1, ([value]) => hexOf(bytesOf(value))),
    unhex: ofKnown(1, 1, fromHex),
    like: ofKnown(2, 3, isLike),
    glob: ofKnown(2, 2, ([pattern, text]) => (globbing(textOf(pattern))(textOf(text)) ? 1n : 0n)),
    printf: taking(1, Infinity, written),
    format: taking(1, Infinity, written),
};
