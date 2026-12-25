// Reads texts as bytes. A model can have hundreds of megabytes of them, and making a text of each number takes longest.

import type { Item } from "glint";
import type { Pause } from "../pause.ts";

const [LINE_END, RETURN, BLANK, BACKSLASH] = [10, 13, 32, 92];
const [ZERO, NINE, PLUS, MINUS, POINT, COMMA] = [48, 57, 43, 45, 46, 44];
const [LARGE_E, SMALL_E] = [69, 101];

/** A number with up to so many digits is exact, and what is behind them doesn't change a point's place. */
const MOST_EXACT = 9e14;

/** The powers of ten that are exact. */
const POWERS = Array.from({ length: 23 }, (_, power) => Number(`1e${power}`));

/** What some programs put in front of a text, to say that it is UTF-8. */
const MARK = [0xef, 0xbb, 0xbf];

/** The parts of a text file, each with whole lines. */
export async function* linesOf(item: Item, pause: Pause, from = 0): AsyncGenerator<Uint8Array> {
    const first = await item.bytes(from, MARK.length);
    const begin = MARK.every((byte, at) => first[at] === byte) ? from + MARK.length : from;
    let rest = new Uint8Array(0);
    let done = begin;
    for await (const part of item.stream(begin)) {
        done += part.length;
        await pause(done, item.size);
        const bytes = withLineEnds(rest.length > 0 ? joined(rest, part) : part);
        const end = endOfLines(bytes);
        if (end > 0) yield bytes.subarray(0, end);
        rest = bytes.slice(end);
    }
    // The second one is for a text whose last line ends with a \ and has nothing to go on with.
    yield joined(rest, new Uint8Array([LINE_END, LINE_END]));
}

/** The same text with the line ends of today, if it comes from an old Mac, where each was a CR alone. */
function withLineEnds(bytes: Uint8Array): Uint8Array {
    const next = bytes.indexOf(RETURN) + 1;
    if (next === 0 || next === bytes.length || bytes[next] === LINE_END) return bytes;
    return bytes.map((character) => (character === RETURN ? LINE_END : character));
}

/** Where the last whole line ends in `bytes`, or 0. One with a \ at its end goes on in the next. */
function endOfLines(bytes: Uint8Array): number {
    let end = bytes.lastIndexOf(LINE_END);
    while (end > 0 && bytes[bytes[end - 1] === RETURN ? end - 2 : end - 1] === BACKSLASH) {
        end = bytes.lastIndexOf(LINE_END, end - 1);
    }
    return end + 1;
}

export function joined(first: Uint8Array, second: Uint8Array): Uint8Array<ArrayBuffer> {
    const bytes = new Uint8Array(first.length + second.length);
    bytes.set(first);
    bytes.set(second, first.length);
    return bytes;
}

/** Goes through the words and numbers of a text. The text has to end with a line. */
export class Words {
    at = 0;
    readonly bytes: Uint8Array;

    constructor(bytes: Uint8Array) {
        this.bytes = bytes;
    }

    get isAtEnd(): boolean {
        return this.at >= this.bytes.length;
    }

    /** Whether there is nothing left in the line. */
    get isAtLineEnd(): boolean {
        return this.next() === LINE_END;
    }

    /** Goes to the next word of the line, and gives its first character. A \ at its end joins the next line to it. */
    next(): number {
        const { bytes } = this;
        let at = this.at;
        for (;;) {
            while (bytes[at] <= BLANK && bytes[at] !== LINE_END) at += 1;
            const end = bytes[at + 1] === RETURN ? at + 2 : at + 1;
            if (bytes[at] !== BACKSLASH || bytes[end] !== LINE_END) break;
            at = end + 1;
        }
        this.at = at;
        return bytes[at];
    }

    /** Goes over `count` characters. */
    after(count: number): this {
        this.at += count;
        return this;
    }

    /** Goes to the beginning of the next line. */
    nextLine(): void {
        const { bytes } = this;
        let at = this.at;
        while (bytes[at] !== LINE_END) at += 1;
        this.at = at + 1;
    }

    /** The word that begins here. It is empty at the end of the line. */
    word(): string {
        this.next();
        const from = this.at;
        while (this.bytes[this.at] > BLANK) this.at += 1;
        return textOf(this.bytes.subarray(from, this.at));
    }

    /** What is left of the line, without the blanks around it. */
    rest(): string {
        const from = this.at;
        while (this.bytes[this.at] !== LINE_END) this.at += 1;
        return textOf(this.bytes.subarray(from, this.at)).trim();
    }

    /** The number that stands here, or NaN when that is none. A comma is as good as a point. */
    number(): number {
        const { bytes } = this;
        let character = this.next();
        let at = this.at;
        const isLess = character === MINUS;
        if (isLess || character === PLUS) character = bytes[++at];
        const from = at;
        let value = 0;
        let power = 0;
        for (; character >= ZERO && character <= NINE; character = bytes[++at]) {
            if (value < MOST_EXACT) value = value * 10 + character - ZERO;
            else power += 1;
        }
        let digits = at - from;
        if (character === POINT || character === COMMA) {
            const begin = at + 1;
            for (character = bytes[++at]; character >= ZERO && character <= NINE; character = bytes[++at]) {
                if (value >= MOST_EXACT) continue;
                value = value * 10 + character - ZERO;
                power -= 1;
            }
            digits += at - begin;
        }
        this.at = at;
        if (digits === 0) return this.#noNumber();
        if (character === SMALL_E || character === LARGE_E) power += this.#power();
        const size = power === 0 ? value : power < 0 && power >= -22 ? value / POWERS[-power] : value * 10 ** power;
        return isLess ? -size : size;
    }

    /** The power of ten behind the e that stands here. */
    #power(): number {
        const { bytes } = this;
        let character = bytes[++this.at];
        const isLess = character === MINUS;
        if (isLess || character === PLUS) character = bytes[++this.at];
        let power = 0;
        for (; character >= ZERO && character <= NINE; character = bytes[++this.at]) {
            power = Math.min(power * 10 + character - ZERO, 999);
        }
        return isLess ? -power : power;
    }

    /** Goes over the word that is no number, such as "nan". */
    #noNumber(): number {
        while (this.bytes[this.at] > BLANK) this.at += 1;
        return Number.NaN;
    }
}

/** What bytes say as UTF-8, or as Windows' old code page where they aren't that. */
export function textOf(bytes: Uint8Array): string {
    const text = new TextDecoder().decode(bytes);
    return text.includes("\ufffd") ? new TextDecoder("windows-1252").decode(bytes) : text;
}

/** An address with its blanks and other signs as they are in a file's name. */
export function decoded(uri: string): string {
    try {
        return decodeURIComponent(uri);
    } catch {
        return uri;
    }
}
