// Bytes, and what is done with them all over: they are joined, and read as texts and numbers.

export type Bytes = Uint8Array<ArrayBuffer>;

/** `bytes` as a text with a character for each, so that a place in the text is the same in the bytes. */
export function latin(bytes: Bytes): string {
    let text = "";
    for (let at = 0; at < bytes.length; at += 4096) text += String.fromCharCode(...bytes.subarray(at, at + 4096));
    return text;
}

/** The bytes of a text that has one in each character. */
export const toBytes = (text: string): Bytes => Uint8Array.from(text, (sign) => sign.charCodeAt(0));

export function joined(parts: readonly Bytes[]): Bytes {
    const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let at = 0;
    for (const part of parts) {
        all.set(part, at);
        at += part.length;
    }
    return all;
}

/** The number that `length` bytes from `at` on are. The greatest comes first, or last when it `isLittle`. */
export function integerAt(bytes: Bytes, at: number, length: number, isLittle = false): number {
    const own = bytes.subarray(at, at + length);
    return (isLittle ? own.toReversed() : own).reduce((number, byte) => number * 256 + byte, 0);
}

/** `number` as `length` bytes, the greatest first, or last when it `isLittle`. */
export function integerBytes(number: number, length: number, isLittle = false): Bytes {
    const bytes = Uint8Array.from({ length }, (_, at) => Math.floor(number / 256 ** at) % 256);
    return isLittle ? bytes : bytes.reverse();
}

/**
 * What `bytes` say as a text, up to the first 0. Most is in plain letters or in UTF-8. What can't be UTF-8 was written by
 * an older program in the way of Windows.
 */
export function textOf(bytes: Bytes): string {
    const end = bytes.indexOf(0);
    const own = end < 0 ? bytes : bytes.subarray(0, end);
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let text = "";
    try {
        text = decoder.decode(own, { stream: true });
        // This fails when the last letter isn't whole.
        decoder.decode();
    } catch {
        // Some programs cut a text by its bytes. Then all before that is in UTF-8, and not only in plain letters.
        if (!/[^\0-\x7f]/.test(text)) text = new TextDecoder("windows-1252").decode(own);
    }
    return text.trim();
}
