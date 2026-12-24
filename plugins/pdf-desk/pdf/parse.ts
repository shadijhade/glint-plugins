// Reads values from the bytes of a PDF. It takes what other readers take: what is broken gives as much as is left of it.

import { latin, toBytes, type Bytes } from "./bytes.ts";
import { isName, nameOf, type Dict, type Home, type Ref, type Value } from "./values.ts";

/** Where in `bytes` the next value is read from. */
export interface Cursor {
    readonly bytes: Bytes;
    at: number;
    /** Whose objects the references are for. */
    readonly home: Home;
}

/** What is no value: `obj`, `>>`, or an operator of a page such as `Tj`. */
export interface Word {
    readonly word: string;
}

/** How deep lists and dictionaries can be in one another. No program makes more than a few dozen of them. */
const MOST_DEPTH = 100;

/** What can only come after an object, and so ends a list or a dictionary whose own end is missing. */
const AFTER_OBJECT = new Set(["endobj", "stream", "endstream", "xref", "trailer", "startxref"]);

const [REGULAR, SPACE, DELIMITER] = [0, 1, 2];

/** Of which kind each byte is. */
const KINDS = new Uint8Array(256);
for (const byte of toBytes("\0\t\n\f\r ")) KINDS[byte] = SPACE;
for (const byte of toBytes("()<>[]{}/%")) KINDS[byte] = DELIMITER;

const [LINE_FEED, RETURN, OPENS, CLOSES, GREATER, BACKSLASH, PERCENT, ZERO, NINE, R] = toBytes("\n\r()>\\%09R");

const ESCAPES: Record<string, string> = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" };

export const isWord = (token: Value | Word | undefined): token is Word =>
    typeof token === "object" && token !== null && "word" in token;

/** Reads the next value or word. There is nothing at the end. */
export function read(cursor: Cursor, depth = 0): Value | Word | undefined {
    skipSpace(cursor);
    const { bytes, at } = cursor;
    if (at >= bytes.length) return undefined;
    if (KINDS[bytes[at]] === REGULAR) return readRegular(cursor);
    const sign = String.fromCharCode(bytes[at]);
    const pair = bytes[at + 1] === bytes[at] && (sign === "<" || sign === ">") ? sign + sign : sign;
    cursor.at += pair.length;
    switch (pair) {
        case "/":
            return nameOf(
                readRun(cursor).replace(/#([0-9A-Fa-f]{2})/g, (_, code) => String.fromCharCode(parseInt(code, 16))),
            );
        case "(":
            return readText(cursor);
        case "<":
            return readHex(cursor);
        case "[":
            return depth < MOST_DEPTH ? [...readUntil("]", cursor, depth)] : { word: pair };
        case "<<":
            return depth < MOST_DEPTH ? readDict(cursor, depth) : { word: pair };
        default:
            return { word: pair };
    }
}

/** Goes past spaces and comments. */
function skipSpace(cursor: Cursor): void {
    const { bytes } = cursor;
    for (; cursor.at < bytes.length; cursor.at += 1) {
        if (bytes[cursor.at] === PERCENT) {
            while (cursor.at < bytes.length && !isLineEnd(bytes[cursor.at])) cursor.at += 1;
        } else if (KINDS[bytes[cursor.at]] !== SPACE) return;
    }
}

export const isSpace = (byte: number): boolean => KINDS[byte] === SPACE;
const isLineEnd = (byte: number): boolean => byte === LINE_FEED || byte === RETURN;

/** The characters up to the next space or delimiter. */
function readRun(cursor: Cursor): string {
    const { bytes, at } = cursor;
    while (cursor.at < bytes.length && KINDS[bytes[cursor.at]] === REGULAR) cursor.at += 1;
    return latin(bytes.subarray(at, cursor.at));
}

/** Reads a number, a reference, `true`, `false`, `null` or another word. */
function readRegular(cursor: Cursor): Value | Word {
    const word = readRun(cursor);
    // `--5` and `1.2.3` are found too. What comes first is what other readers take.
    const [, signs, digits] = /^([+-]*)(\d*\.?\d*)/.exec(word) ?? [];
    if (signs || digits) {
        const number = Number(digits) || 0;
        if (signs) return signs.includes("-") ? -number : number;
        return (/^\d+$/.test(word) && readReference(cursor, number)) || number;
    }
    if (word === "true" || word === "false") return word === "true";
    return word === "null" ? null : { word };
}

/** The reference that `number` begins, when `0 R` comes after it. */
function readReference(cursor: Cursor, number: number): Ref | undefined {
    const { bytes, at } = cursor;
    skipSpace(cursor);
    if (bytes[cursor.at] >= ZERO && bytes[cursor.at] <= NINE && /^\d+$/.test(readRun(cursor))) {
        skipSpace(cursor);
        if (bytes[cursor.at] === R && readRun(cursor) === "R") return { home: cursor.home, number };
    }
    cursor.at = at;
    return undefined;
}

/** Reads the values up to the word that `ends` them. Words between them mean nothing. */
function* readUntil(ends: string, cursor: Cursor, depth: number): Generator<Value> {
    while (true) {
        const before = cursor.at;
        const token = read(cursor, depth + 1);
        if (token === undefined) return;
        if (!isWord(token)) yield token;
        else if (token.word === ends) return;
        else if (token.word === ">>" || AFTER_OBJECT.has(token.word)) {
            cursor.at = before;
            return;
        }
    }
}

function readDict(cursor: Cursor, depth: number): Dict {
    const dict: Dict = new Map();
    let key: string | undefined;
    for (const value of readUntil(">>", cursor, depth)) {
        if (key !== undefined) {
            dict.set(key, value);
            key = undefined;
        } else if (isName(value)) key = value.name;
    }
    return dict;
}

/** Reads a text up to the `)` that ends it. There can be others in it, in pairs. */
function readText(cursor: Cursor): Bytes {
    const { bytes } = cursor;
    const text: number[] = [];
    for (let open = 1; cursor.at < bytes.length;) {
        const byte = bytes[cursor.at];
        cursor.at += 1;
        if (byte === OPENS) open += 1;
        else if (byte === CLOSES) open -= 1;
        if (open === 0) break;
        if (byte === BACKSLASH) text.push(...readEscape(cursor));
        else if (byte === RETURN) {
            // However a line ends in the file, it does so with a single byte in the text.
            if (bytes[cursor.at] === LINE_FEED) cursor.at += 1;
            text.push(LINE_FEED);
        } else text.push(byte);
    }
    return Uint8Array.from(text);
}

/** What stands behind a `\` in a text: a letter, up to three octal digits, or the end of a line, which isn't in the text. */
function readEscape(cursor: Cursor): Bytes {
    const ahead = latin(cursor.bytes.subarray(cursor.at, cursor.at + 3));
    const [taken] = /^([0-7]{1,3}|\r\n|[^]?)/.exec(ahead) ?? [""];
    cursor.at += taken.length;
    if (/^[0-7]/.test(taken)) return Uint8Array.of(parseInt(taken, 8));
    return /^[\r\n]/.test(taken) ? new Uint8Array() : toBytes(ESCAPES[taken] ?? taken);
}

function readHex(cursor: Cursor): Bytes {
    const { bytes, at } = cursor;
    const end = bytes.indexOf(GREATER, at);
    cursor.at = end < 0 ? bytes.length : end + 1;
    const digits = latin(bytes.subarray(at, end < 0 ? bytes.length : end)).replace(/[^0-9A-Fa-f]/g, "");
    // The last digit can be missing. It is 0 then.
    return Uint8Array.from(digits.match(/..?/g) ?? [], (pair) => parseInt(pair.padEnd(2, "0"), 16));
}
