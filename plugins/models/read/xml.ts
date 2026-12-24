// Goes through the tags of an XML as bytes. That of a 3MF can have hundreds of megabytes, which nobody wants as a text
// or as a tree.

import { say } from "../words.ts";
import { joined, textOf, Words } from "./text.ts";

const [LESS, GREATER, SLASH, COLON, EQUALS, EXCLAMATION, QUESTION, MINUS] = [60, 62, 47, 58, 61, 33, 63, 45];
const [QUOTE, APOSTROPHE, BLANK] = [34, 39, 32];

/** The most attributes of a tag that are looked at. */
const MOST = 32;

/** The most bytes from the end of a tag to that of the next. Where there are more, a sign is missing that ends one. */
const LONGEST = 4 << 20;

/** Goes through the tags of an XML that comes in `parts`. Those of each have to be looked at until there is no next. */
export async function* tagsIn(parts: AsyncIterable<Uint8Array>): AsyncGenerator<Tags> {
    let rest = new Uint8Array(0);
    for await (const part of parts) {
        const tags = new Tags(rest.length > 0 ? joined(rest, part) : part);
        yield tags;
        rest = tags.rest();
        if (rest.length > LONGEST) throw new Error(say("It is broken and can't be read"));
    }
}

/** One tag after another. The names of tags and attributes are looked at without what stands before a colon. */
export class Tags {
    /** Whether it is one such as `</mesh>`, and whether it is one such as `<mesh/>`, which has nothing in it. */
    isEnd = false;
    isEmpty = false;
    readonly #bytes: Uint8Array;
    readonly #words: Words;
    /** Where the tag before ends, and this one begins and ends. */
    #before = 0;
    #from = 0;
    #to = 0;
    #name = 0;
    #nameEnd = 0;
    /** For each attribute where its name begins and ends, and its value. */
    readonly #attributes = new Uint32Array(MOST * 4);
    #count = 0;
    /** Where the name that was passed last begins behind its colon. */
    #local = 0;

    constructor(bytes: Uint8Array) {
        this.#bytes = bytes;
        this.#words = new Words(bytes);
    }

    /** Goes to the next tag. It is false when there is none that is whole. */
    next(): boolean {
        const bytes = this.#bytes;
        this.#before = this.#to;
        for (let at = this.#to; ;) {
            while (at < bytes.length && bytes[at] !== LESS) at += 1;
            if (at + 1 >= bytes.length) return false;
            const first = bytes[at + 1];
            if (first !== EXCLAMATION && first !== QUESTION) return this.#read(at);
            at = this.#endOfOther(at);
            if (at < 0) return false;
        }
    }

    /** What is left once there is no next tag. It belongs before the next part. */
    rest(): Uint8Array<ArrayBuffer> {
        return this.#bytes.slice(this.#before);
    }

    /** Where a comment or something else ends that is no tag, or -1. */
    #endOfOther(at: number): number {
        const bytes = this.#bytes;
        const isComment = bytes[at + 2] === MINUS && bytes[at + 3] === MINUS;
        let end = bytes.indexOf(GREATER, at + (isComment ? 6 : 2));
        while (isComment && end > 0 && !(bytes[end - 1] === MINUS && bytes[end - 2] === MINUS)) {
            end = bytes.indexOf(GREATER, end + 1);
        }
        return end < 0 ? -1 : end + 1;
    }

    /** Reads the tag that begins at `from`, and where its attributes are. */
    #read(from: number): boolean {
        const bytes = this.#bytes;
        const attributes = this.#attributes;
        this.isEnd = bytes[from + 1] === SLASH;
        let at = from + (this.isEnd ? 2 : 1);
        this.#name = at;
        at = this.#endOfName(at);
        this.#name = this.#local;
        this.#nameEnd = at;
        this.#count = 0;
        for (;;) {
            while (bytes[at] <= BLANK) at += 1;
            if (at >= bytes.length) return false;
            if (bytes[at] === GREATER) break;
            const begin = at;
            at = this.#endOfName(at);
            if (at === begin) {
                at += 1;
                continue;
            }
            const [name, nameEnd] = [this.#local, at];
            while (at < bytes.length && bytes[at] !== QUOTE && bytes[at] !== APOSTROPHE && bytes[at] !== GREATER) {
                at += 1;
            }
            if (bytes[at] === GREATER) break;
            const quote = bytes[at];
            const value = at + 1;
            for (at = value; at < bytes.length && bytes[at] !== quote;) at += 1;
            if (at >= bytes.length) return false;
            if (this.#count < MOST) {
                const place = this.#count * 4;
                attributes[place] = name;
                attributes[place + 1] = nameEnd;
                attributes[place + 2] = value;
                attributes[place + 3] = at;
                this.#count += 1;
            }
            at += 1;
        }
        this.isEmpty = bytes[at - 1] === SLASH;
        this.#from = from;
        this.#to = at + 1;
        return true;
    }

    #endOfName(from: number): number {
        const bytes = this.#bytes;
        this.#local = from;
        let at = from;
        for (; at < bytes.length; at += 1) {
            const character = bytes[at];
            if (character <= BLANK || character === EQUALS || character === GREATER || character === SLASH) break;
            if (character === COLON) this.#local = at + 1;
        }
        return at;
    }

    is(name: string): boolean {
        return this.#isAt(name, this.#name, this.#nameEnd);
    }

    #isAt(name: string, from: number, to: number): boolean {
        if (to - from !== name.length) return false;
        for (let at = 0; at < name.length; at += 1) if (this.#bytes[from + at] !== name.charCodeAt(at)) return false;
        return true;
    }

    /** Where the attribute called `name` stands among the others, or -1. */
    #find(name: string): number {
        const attributes = this.#attributes;
        for (let at = 0; at < this.#count * 4; at += 4) {
            if (this.#isAt(name, attributes[at], attributes[at + 1])) return at;
        }
        return -1;
    }

    /** The number that an attribute has. It is NaN when it isn't there. */
    number(name: string): number {
        const at = this.#find(name);
        if (at < 0) return Number.NaN;
        this.#words.at = this.#attributes[at + 2];
        return this.#words.number();
    }

    /** What an attribute says, or nothing when it isn't there. */
    text(name: string): string | undefined {
        const at = this.#find(name);
        if (at < 0) return undefined;
        return plainText(textOf(this.#bytes.subarray(this.#attributes[at + 2], this.#attributes[at + 3])));
    }

    /** The text between the tag before this one and this one. */
    textBefore(): string {
        return plainText(textOf(this.#bytes.subarray(this.#before, this.#from))).trim();
    }
}

const SIGNS: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

/** A text with the signs in it that XML writes in another way, such as `&lt;` and `&#228;`. */
function plainText(text: string): string {
    return text.replaceAll(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (written, hexadecimal, decimal, name) => {
        const code = Number.parseInt(hexadecimal ?? decimal, hexadecimal ? 16 : 10);
        if (Number.isNaN(code)) return SIGNS[name] ?? written;
        return code <= 0x10ffff ? String.fromCodePoint(code) : written;
    });
}
