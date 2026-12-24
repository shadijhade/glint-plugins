// The ways in which bytes are written down as text in a mail: Base64, quoted-printable, uuencode and percents.

import { type Bytes, bytesOf, joined } from "./bytes.ts";

/** What stands for no bits. */
const NONE = 255;

/** What each byte stands for in Base64. */
const SIX_BITS = new Uint8Array(256).fill(NONE);
for (const [bits, sign] of bytesOf("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/").entries()) {
    SIX_BITS[sign] = bits;
}

const EQUALS = "=".charCodeAt(0);
const UNDERSCORE = "_".charCodeAt(0);
const SPACE = 32;

/**
 * The bytes that a text in Base64 stands for. Whatever doesn't belong there is passed over, as RFC 2045 wants it. Behind
 * a "=" another text can follow, as some programs encode a file piece by piece.
 */
export function fromBase64(text: string | Bytes): Bytes {
    const signs = typeof text === "string" ? bytesOf(text) : text;
    const bytes = new Uint8Array(Math.ceil((signs.length * 3) / 4));
    let length = 0;
    let held = 0;
    let count = 0;
    for (let at = 0; at < signs.length; at += 1) {
        const bits = SIX_BITS[signs[at]];
        if (bits === NONE) {
            if (signs[at] === EQUALS) count = 0;
            continue;
        }
        held = ((held << 6) | bits) & 0xffffff;
        count += 6;
        if (count < 8) continue;
        count -= 8;
        bytes[length] = held >> count;
        length += 1;
    }
    return bytes.subarray(0, length);
}

/** How many bytes are encoded at once. It is a multiple of what a line has, so that all lines are full. */
const PIECE = 57 * 4096;

/** Bytes as Base64 in lines of 76 signs, piece by piece. */
export function* base64Lines(bytes: Bytes): Generator<Bytes> {
    for (let at = 0; at < bytes.length; at += PIECE) {
        const signs = bytes.subarray(at, at + PIECE).toBase64();
        yield bytesOf(signs.replace(/.{1,76}/g, "$&\r\n"));
    }
}

/**
 * The bytes that a quoted-printable text stands for: "=C3" is a byte, and a "=" at the end of a line joins it with the
 * next. With `isWord` it is a word in a head, where "_" is a space.
 */
export function fromQuotedPrintable(text: Bytes, { isWord = false } = {}): Bytes {
    const bytes = new Uint8Array(text.length);
    let length = 0;
    let at = 0;
    while (at < text.length) {
        const sign = text[at];
        const byte = sign === EQUALS ? digitOf(text[at + 1]) * 16 + digitOf(text[at + 2]) : NaN;
        const next = sign === EQUALS && Number.isNaN(byte) ? afterBlank(text, at + 1) : undefined;
        if (next !== undefined) {
            at = next;
            continue;
        }
        const plain = isWord && sign === UNDERSCORE ? SPACE : sign;
        bytes[length] = Number.isNaN(byte) ? plain : byte;
        length += 1;
        at += Number.isNaN(byte) ? 1 : 3;
    }
    return bytes.subarray(0, length);
}

/** What the sign of a hexadecimal digit stands for. */
function digitOf(sign: number): number {
    if (sign >= 48 && sign <= 57) return sign - 48;
    const letter = sign & ~32;
    return letter >= 65 && letter <= 70 ? letter - 55 : NaN;
}

/** Where the next line begins, if nothing but spaces stands before it. */
function afterBlank(text: Bytes, from: number): number | undefined {
    let at = from;
    while (text[at] === SPACE || text[at] === 9 || text[at] === 13) at += 1;
    if (at >= text.length) return at;
    return text[at] === 10 ? at + 1 : undefined;
}

/** A file that stands in a text as uuencode. */
export interface Uuencoded {
    readonly name: string;
    readonly bytes: Bytes;
}

/** Takes the files out of a `text` that stand in it from "begin 644 photo.jpg" to "end". */
export function takeUuencoded(text: string): { text: string; files: Uuencoded[] } {
    const files: Uuencoded[] = [];
    if (!/^begin [0-7]{3,4} /m.test(text)) return { text, files };
    const lines = text.split(/\r?\n/);
    const others: string[] = [];
    for (let at = 0; at < lines.length; at += 1) {
        const [, name] = /^begin [0-7]{3,4} (\S.*)$/.exec(lines[at]) ?? [];
        const end = name ? endOfUuencoded(lines, at + 1) : -1;
        if (name && end > 0) {
            files.push({ name, bytes: fromUuencode(lines.slice(at + 1, end)) });
            at = end;
        } else others.push(lines[at]);
    }
    return { text: others.join("\n"), files };
}

/** The number of the line with "end", if all lines before it are as they have to be, or else -1. */
function endOfUuencoded(lines: readonly string[], from: number): number {
    for (let at = from; at < lines.length; at += 1) {
        if (/^end\s*$/.test(lines[at])) return at;
        if (!/^[ -`]{0,90}$/.test(lines[at])) return -1;
    }
    return -1;
}

/** Each line begins with a sign for how many bytes it has, and then has four signs for three of them. */
function fromUuencode(lines: readonly string[]): Bytes {
    const bytes = new Uint8Array(lines.reduce((sum, line) => sum + sixBitsAt(line, 0), 0));
    let done = 0;
    for (const line of lines) {
        const end = done + sixBitsAt(line, 0);
        for (let at = 1; done < end; at += 4) {
            const group = [0, 1, 2, 3].reduce((bits, next) => (bits << 6) | sixBitsAt(line, at + next), 0);
            for (let shift = 16; shift >= 0 && done < end; shift -= 8) {
                bytes[done] = group >> shift;
                done += 1;
            }
        }
    }
    return bytes;
}

/** A space and "`" are both 0. A line can be shorter than it says, as some programs take the spaces at its end away. */
const sixBitsAt = (line: string, at: number): number => (at < line.length ? (line.charCodeAt(at) - 32) & 63 : 0);

/** The bytes of a text in which some of them are written as in an address: "Caf%C3%A9". */
export function fromPercents(text: string): Bytes {
    const parts = text.split(/((?:%[0-9a-f]{2})+)/i);
    return joined(parts.map((part, at) => (at % 2 > 0 ? bytesIn(part) : bytesOf(part))));
}

const bytesIn = (percents: string): Bytes =>
    Uint8Array.from(percents.slice(1).split("%"), (digits) => parseInt(digits, 16));

/** The bytes in an address that is a file itself: "data:image/png;base64,iVBOR" (RFC 2397). */
export function fromDataAddress(address: string): Bytes {
    const comma = address.indexOf(",");
    const content = fromPercents(address.slice(comma + 1));
    return /;\s*base64\s*$/i.test(address.slice(0, comma)) ? fromBase64(content) : content;
}
