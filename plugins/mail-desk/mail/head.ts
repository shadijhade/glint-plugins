// The head of a message or of one of its parts: its fields, and what is described in them (RFC 5322, 2045 and 2231).

import { type Bytes, bytesOf, endOfLine, joined, nextLine } from "../bytes/bytes.ts";
import { textIn, utf8In } from "../bytes/charsets.ts";
import { fromPercents } from "../bytes/encodings.ts";
import { decoded } from "./encoded.ts";

export interface Field {
    /** As it is written: "Subject". */
    readonly name: string;
    /** Without the breaks of its lines. */
    readonly value: string;
}

export interface Head {
    /** All of it, as it came. */
    readonly text: string;
    readonly fields: readonly Field[];
}

export const NO_HEAD: Head = { text: "", fields: [] };

/** The most bytes that are taken for a head. No program writes nearly as many. */
const MOST = 2 ** 20;

const COLON = 58;
const SPACE = 32;
const TAB = 9;

/** Reads the head that is at the start of the `bytes`. The body begins behind the empty line after it. */
export function headIn(bytes: Bytes): { head: Head; body: number } {
    let at = 0;
    while (at < bytes.length && at < MOST) {
        const end = endOfLine(bytes, at);
        const isMore = at > 0 && (bytes[at] === SPACE || bytes[at] === TAB);
        if (end === at) return { head: headFrom(bytes.subarray(0, at)), body: nextLine(bytes, at) };
        // Where the empty line is missing, the text begins with the first line that is no field.
        if (!isMore && !isField(bytes, at)) break;
        at = nextLine(bytes, at);
    }
    return { head: headFrom(bytes.subarray(0, at)), body: at };
}

/** Whether the line that is at `at` begins with a name and a colon. */
export function isField(bytes: Bytes, at: number): boolean {
    let end = at;
    while (bytes[end] > SPACE && bytes[end] < 127 && bytes[end] !== COLON) end += 1;
    if (end === at) return false;
    while (bytes[end] === SPACE || bytes[end] === TAB) end += 1;
    return bytes[end] === COLON;
}

export function headFrom(bytes: Bytes): Head {
    const text = utf8In(bytes) ?? linesIn(bytes);
    const fields: { name: string; lines: string[] }[] = [];
    for (const line of text.split(/\r?\n/)) {
        const colon = line.indexOf(":");
        if (/^[ \t]/.test(line)) fields.at(-1)?.lines.push(line);
        else if (colon > 0) fields.push({ name: line.slice(0, colon).trim(), lines: [line.slice(colon + 1)] });
    }
    return { text, fields: fields.map(({ name, lines }) => ({ name, value: lines.join("").trim() })) };
}

/** A head in which not all lines are UTF-8. Each of them is read by itself, so that one doesn't spoil the others. */
function linesIn(bytes: Bytes): string {
    let text = "";
    for (let at = 0; at < bytes.length; at = nextLine(bytes, at)) {
        text += textIn(bytes.subarray(at, nextLine(bytes, at)));
    }
    return text;
}

/** What the first field with this name has. Capitals don't matter in names. */
export const valueOf = ({ fields }: Head, name: string): string | undefined =>
    fields.find((field) => isCalled(field, name))?.value;

export const valuesOf = ({ fields }: Head, name: string): string[] =>
    fields.filter((field) => isCalled(field, name)).map(({ value }) => value);

export const isCalled = (field: Field, name: string): boolean =>
    field.name.length === name.length && field.name.toLowerCase() === name.toLowerCase();

/** A value with more about it behind it, as in `text/plain; charset=utf-8`. */
export interface Described {
    /** In small letters. */
    readonly value: string;
    /** By their names in small letters. */
    readonly about: ReadonlyMap<string, string>;
}

/** One of the pieces that a long value can stand in: `name*0*=utf-8''Caf%C3; name*1*=%A9.pdf` has two of them. */
interface Piece {
    /** It is missing where the value is written the old way: `name="Caf=?utf-8?Q?=C3=A9?=.pdf"`. */
    readonly number?: number;
    readonly isEncoded: boolean;
    readonly text: string;
}

export function described(field = ""): Described {
    const [value, ...others] = partsOf(field);
    const pieces = new Map<string, Piece[]>();
    for (const other of others) {
        const equals = other.indexOf("=");
        const key = other.slice(0, equals).trim().toLowerCase();
        const [, name, number, star] = /^([^*]+)(?:\*(\d{1,4}))?(\*)?$/.exec(key) ?? [];
        if (equals < 0 || !name) continue;
        const text = unquoted(other.slice(equals + 1));
        const piece = { number: number || star ? Number(number ?? 0) : undefined, isEncoded: Boolean(star), text };
        const known = pieces.get(name) ?? [];
        known.push(piece);
        pieces.set(name, known);
    }
    const about = Array.from(pieces, ([name, pieces]) => [name, together(pieces)] as const);
    return { value: value.toLowerCase(), about: new Map(about) };
}

/** The parts between the semicolons, but for those that stand in quotes. */
export function partsOf(field: string): string[] {
    const parts: string[] = [];
    let begin = 0;
    let isQuoted = false;
    for (let at = 0; at < field.length; at += 1) {
        if (isQuoted && field[at] === "\\") at += 1;
        else if (field[at] === '"') isQuoted = !isQuoted;
        else if (field[at] === ";" && !isQuoted) {
            parts.push(field.slice(begin, at).trim());
            begin = at + 1;
        }
    }
    parts.push(field.slice(begin).trim());
    return parts;
}

/** What stands in quotes, or else all of it but for a comment at its end. */
function unquoted(text: string): string {
    const plain = text.trim();
    if (plain.startsWith('"')) {
        return plain
            .slice(1)
            .replace(/"[^"]*$/, "")
            .replace(/\\(.)/g, "$1");
    }
    const comment = plain.endsWith(")") ? plain.lastIndexOf("(") : -1;
    return comment > 0 ? plain.slice(0, comment).trimEnd() : plain;
}

function together(pieces: readonly Piece[]): string {
    const inOrder = pieces
        .filter(({ number }) => number !== undefined)
        .sort((one, other) => Number(one.number) - Number(other.number));
    // Many programs write the old way beside the new one, for programs that don't know that yet.
    if (inOrder.length === 0) return decoded(pieces[0].text);
    const [start] = inOrder;
    // Only an encoded one begins with its charset and its language: "utf-8'en'Caf%C3%A9". In others "'" is just a sign.
    const about = start.isEncoded ? /^([^']*)'[^']*'([^]*)$/.exec(start.text) : undefined;
    const [, charset = "", first = start.text] = about ?? [];
    // A character can be cut in two between the pieces, so their bytes are joined first.
    const bytes = inOrder.map(({ text, isEncoded }, at) => {
        const own = at === 0 ? first : text;
        return isEncoded ? fromPercents(own) : bytesOf(own);
    });
    return textIn(joined(bytes), charset);
}
