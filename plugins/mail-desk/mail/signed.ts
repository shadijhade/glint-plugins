// Signed and encrypted messages as S/MIME has them (RFC 5652 and 8551). In a signed one, the message is there to be read.

import { type Bytes, characters, joined, standsAt } from "../bytes/bytes.ts";
import { fromBase64 } from "../bytes/encodings.ts";
import type { Seal } from "./message.ts";

/** Something in ASN.1, by which each value is in another. */
interface Element {
    readonly tag: number;
    /** Where what is in it begins and ends, and where the next one begins. */
    readonly begin: number;
    readonly end: number;
    readonly next: number;
}

const DEEPEST = 10;

/** In a list or in a text in pieces, there are other elements. */
const HAS_OTHERS = 0x20;

/** The names of what is signed, 1.2.840.113549.1.7.2, and of what is locked with a key, 1.2.840.113549.1.7.3. */
const PKCS7 = [0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x07];
const SIGNED = Uint8Array.from([...PKCS7, 2]);
const LOCKED = [
    Uint8Array.from([...PKCS7, 3]),
    // The same with a check that nobody changed it: 1.2.840.113549.1.9.16.1.23.
    Uint8Array.from([0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x09, 0x10, 0x01, 0x17]),
];

/** What the file of a sealed message is, and the message in it where that can be read. It is nothing for another file. */
export function opened(file: Bytes): { seal: Seal; content?: Bytes } | undefined {
    const bytes = file[0] === 0x30 ? file : fromBase64(characters(file).replace(/^--.*$/gm, ""));
    const [kind, content] = childrenOf(bytes, elementAt(bytes, 0));
    if (!kind || !content) return undefined;
    if (LOCKED.some((name) => standsAt(bytes, name, kind.begin))) return { seal: "encrypted" };
    if (!standsAt(bytes, SIGNED, kind.begin)) return undefined;
    // A version, the ways to calculate the sum that is signed, and then what is signed: its kind, and the message.
    const [, , inside] = childrenOf(bytes, childrenOf(bytes, content)[0]);
    const [, message] = childrenOf(bytes, inside);
    const [octets] = childrenOf(bytes, message);
    return { seal: "signed", content: octets && textOf(bytes, octets) };
}

function elementAt(bytes: Bytes, at: number, depth = 0): Element | undefined {
    const [tag, first] = bytes.subarray(at, at + 2);
    if (first === undefined || depth > DEEPEST) return undefined;
    if (first === 0x80) {
        // Its length isn't said: it goes on until two zeros.
        let end = at + 2;
        while (end < bytes.length && (bytes[end] !== 0 || bytes[end + 1] !== 0)) {
            const inside = elementAt(bytes, end, depth + 1);
            if (!inside) return undefined;
            end = inside.next;
        }
        return { tag, begin: at + 2, end, next: end + 2 };
    }
    // Up to 127 it is the length, and from there on how many bytes the length has.
    const count = first < 0x80 ? 0 : first & 0x7f;
    if (count > 4) return undefined;
    const begin = at + 2 + count;
    const length = bytes.subarray(at + 2, begin).reduce((sum, byte) => sum * 256 + byte, 0);
    const next = begin + (count === 0 ? first : length);
    return { tag, begin, end: Math.min(next, bytes.length), next };
}

function childrenOf(bytes: Bytes, parent: Element | undefined): Element[] {
    const children: Element[] = [];
    let at = parent?.begin ?? 0;
    while (parent && at < parent.end) {
        const child = elementAt(bytes, at);
        if (!child) break;
        children.push(child);
        at = child.next;
    }
    return children;
}

/** The bytes of a text, which can stand there in pieces. */
function textOf(bytes: Bytes, element: Element, depth = 0): Bytes {
    if (!(element.tag & HAS_OTHERS) || depth > DEEPEST) return bytes.subarray(element.begin, element.end);
    return joined(childrenOf(bytes, element).map((piece) => textOf(bytes, piece, depth + 1)));
}
