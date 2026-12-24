// The lines that contacts and calendars are made of (RFC 6350 and 5545): "TEL;TYPE=work:+49 30 1234".

import { type Bytes, characters, endOfLine, fromCharacters, nextLine } from "../bytes/bytes.ts";
import { textIn } from "../bytes/charsets.ts";
import { fromQuotedPrintable } from "../bytes/encodings.ts";

export interface Line {
    /** In capital letters: "TEL". */
    readonly name: string;
    /** What joins some lines of a contact, as "item1" in "item1.TEL" and in "item1.X-ABLABEL". */
    readonly group: string;
    /** What is said about the value, by names in capital letters. */
    readonly about: ReadonlyMap<string, readonly string[]>;
    /** As it stands there: a "," or ";" that is no sign between two values has a "\" before it. */
    readonly value: string;
    /** Where the line begins in the bytes, and where the next one does. */
    readonly at: number;
    readonly end: number;
}

export function* linesIn(bytes: Bytes): Generator<Line> {
    let at = 0;
    while (at < bytes.length) {
        const { text, end } = unfolded(bytes, at);
        const colon = colonIn(text);
        if (colon > 0) yield { ...lineOf(text.slice(0, colon), text.slice(colon + 1)), at, end };
        at = end;
    }
}

const SPACE = 32;
const TAB = 9;
const IS_QUOTED_PRINTABLE = /;(ENCODING=)?QUOTED-PRINTABLE/i;
const IS_BASE64 = /;(ENCODING=)?"?(B|BASE64)"?(;|$)/i;

/** The line at `at` with those that it goes on in, as a text with a character for each byte. */
function unfolded(bytes: Bytes, at: number): { text: string; end: number } {
    const pieces: string[] = [];
    let end = at;
    const take = (skipped: number) => {
        pieces.push(characters(bytes.subarray(end + skipped, endOfLine(bytes, end))));
        end = nextLine(bytes, end);
    };
    take(0);
    const [head] = pieces[0].split(":", 1);
    const isQuotedPrintable = IS_QUOTED_PRINTABLE.test(head);
    const isBase64 = IS_BASE64.test(head);
    while (end < bytes.length) {
        const last = pieces[pieces.length - 1];
        if (isQuotedPrintable && last.endsWith("=")) {
            pieces[pieces.length - 1] = last.slice(0, -1);
            take(0);
        } else if (bytes[end] === SPACE || bytes[end] === TAB) take(1);
        else if (isBase64 && hasOnlyBase64(bytes, end)) take(0);
        else break;
    }
    return { text: pieces.join(""), end };
}

/** Version 2.1 lets Base64 go on at the start of the next line, up to an empty one. */
const hasOnlyBase64 = (bytes: Bytes, at: number): boolean =>
    /^[A-Za-z0-9+/]+=*$/.test(characters(bytes.subarray(at, endOfLine(bytes, at))));

/** The most signs before the colon of a line. What has more of them is something else. */
const LONGEST_HEAD = 10_000;

/** Where the first colon is that doesn't stand in quotes. */
function colonIn(line: string): number {
    let isQuoted = false;
    for (let at = 0; at < line.length && at < LONGEST_HEAD; at += 1) {
        if (line[at] === '"') isQuoted = !isQuoted;
        else if (line[at] === ":" && !isQuoted) return at;
    }
    return -1;
}

function lineOf(head: string, value: string): Omit<Line, "at" | "end"> {
    const [path = "", ...others] = head.match(/(?:"[^"]*"|[^;"])+/g) ?? [];
    const dot = path.lastIndexOf(".");
    const about = new Map<string, readonly string[]>();
    for (const other of others) {
        const [, name, values = other] = /^\s*([^="\s]+)\s*=(.*)$/s.exec(other) ?? [];
        const key = (name ?? nameOfBare(other)).toUpperCase();
        about.set(key, [...(about.get(key) ?? []), ...(values.match(/"[^"]*"|[^,"]+/g) ?? []).map(plain)]);
    }
    return {
        name: path
            .slice(dot + 1)
            .trim()
            .toUpperCase(),
        group: path.slice(0, Math.max(dot, 0)).trim().toLowerCase(),
        about,
        value: valueOf(value, head, about.get("CHARSET")?.[0]),
    };
}

/** Version 2.1 has some that are said without a name: "TEL;HOME;VOICE" and "PHOTO;JPEG;BASE64". */
const nameOfBare = (value: string): string =>
    /^\s*(quoted-printable|base64|[78]bit)\s*$/i.test(value) ? "ENCODING" : "TYPE";

function valueOf(value: string, head: string, charset: string | undefined): string {
    if (IS_BASE64.test(head)) return value;
    const bytes = fromCharacters(value);
    return textIn(IS_QUOTED_PRINTABLE.test(head) ? fromQuotedPrintable(bytes) : bytes, charset);
}

/** A value before the colon. A "^" stands there for signs that can't (RFC 6868). */
const plain = (value: string): string =>
    textIn(fromCharacters(value.replaceAll('"', "")))
        .replace(/\^([n^'])/g, (_, sign: string) => (sign === "n" ? "\n" : sign === "'" ? '"' : "^"))
        .trim();

/** The parts of a value between those `sign`s that have no "\" before them. */
export function partsOf(value: string, sign: "," | ";"): string[] {
    const parts: string[] = [];
    let begin = 0;
    for (let at = 0; at < value.length; at += 1) {
        if (value[at] === "\\") at += 1;
        else if (value[at] === sign) {
            parts.push(unescaped(value.slice(begin, at)));
            begin = at + 1;
        }
    }
    return [...parts, unescaped(value.slice(begin))];
}

/** A value as a text. "\n" begins a new line in it. */
export const unescaped = (value: string): string =>
    value.replace(/\\([^])/g, (_, sign: string) => (/n/i.test(sign) ? "\n" : sign)).replace(/\r\n?/g, "\n");
