// Bytes, parts of them, and what they are as texts.

import { broken, tooLarge } from "./broken.ts";

/** How many bytes a value can have. To write it down takes several times as much memory. */
export const LARGEST = 2 ** 24;

export const viewOf = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.length);

/** Some of the bytes, all of which have to be there. */
export function cut(bytes: Uint8Array, from: number, to: number): Uint8Array {
    if (from >= 0 && from <= to && to <= bytes.length) return bytes.subarray(from, to);
    throw broken();
}

const DECODER = new TextDecoder("utf-8", { ignoreBOM: true });

/**
 * A text with something else wherever a part of it stands. Millions of them would take `replaceAll` too much memory.
 */
export const replaced = (text: string, part: string | RegExp, by: string): string => text.split(part).join(by);

/** The text that is written in UTF-8. */
export function utf8From(bytes: Uint8Array): string {
    if (bytes.length > LARGEST) throw tooLarge();
    return DECODER.decode(bytes);
}

/** Whether bytes are a text in UTF-8. The last character can be cut off. */
export function isUtf8(bytes: Uint8Array): boolean {
    try {
        new TextDecoder("utf-8", { fatal: true }).decode(bytes, { stream: true });
        return true;
    } catch {
        return false;
    }
}

/** Characters that no text has. In what is packed, and in pictures, they are everywhere. */
export const NO_TEXT = /[\0-\x08\x0e-\x1f]/g;

/** The same bytes by themselves. A part of others keeps all of those in memory. */
export function copyOf(bytes: Uint8Array): Uint8Array {
    if (bytes.length > LARGEST) throw tooLarge();
    return bytes.slice();
}

const DIGITS = new TextEncoder().encode("0123456789ABCDEF");

/** Room for the digits of some bytes, until they are a text. */
const ROOM = new Uint8Array(1 << 16);

/** Two digits for each byte, as in SQL. */
export function hexOf(bytes: Uint8Array): string {
    let hex = "";
    for (let from = 0; from < bytes.length; from += ROOM.length / 2) {
        const part = bytes.subarray(from, from + ROOM.length / 2);
        for (let at = 0; at < part.length; at += 1) {
            ROOM[2 * at] = DIGITS[part[at] >> 4];
            ROOM[2 * at + 1] = DIGITS[part[at] & 15];
        }
        hex += DECODER.decode(ROOM.subarray(0, 2 * part.length));
    }
    return hex;
}

/** The bytes that an even number of digits stands for. */
export function bytesFromHex(hex: string): Uint8Array {
    return Uint8Array.from({ length: hex.length / 2 }, (_, index) => parseInt(hex.slice(index * 2, index * 2 + 2), 16));
}

/** Sixteen bytes as people write such a number: "123e4567-e89b-12d3-a456-426614174000". */
export function uuidOf(bytes: Uint8Array): string {
    return hexOf(bytes)
        .toLowerCase()
        .replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
}
