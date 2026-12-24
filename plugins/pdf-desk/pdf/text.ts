// Texts that people read, such as titles and names. PDF has them in one of three encodings, and the first bytes say which.

import { joined, latin, toBytes, type Bytes } from "./bytes.ts";

/** What PDF's own encoding has where Latin-1 has nothing. All other characters are the same there. */
const OWN: Record<number, string> = Object.fromEntries([
    ...[..."˘ˇˆ˙˝˛˚˜"].map((sign, at) => [0x18 + at, sign]),
    ...[..."•†‡…—–ƒ⁄‹›−‰„“”‘’‚™ﬁﬂŁŒŠŸŽıłœšž"].map((sign, at) => [0x80 + at, sign]),
    [0xa0, "€"],
]);

const [UTF_16_BIG, UTF_16_LITTLE, UTF_8] = ["\xfe\xff", "\xff\xfe", "\xef\xbb\xbf"];

/** What stands around the language of a part of the text. */
const LANGUAGE_MARKS = /\x1b[^\x1b]*\x1b/g;

export function textOf(bytes: Bytes): string {
    const begins = latin(bytes.subarray(0, 3));
    if (begins.startsWith(UTF_16_BIG)) return decoded(bytes.subarray(2), "utf-16be");
    // The standard doesn't have it, but some programs write it.
    if (begins.startsWith(UTF_16_LITTLE)) return decoded(bytes.subarray(2), "utf-16le");
    if (begins === UTF_8) return decoded(bytes.subarray(3), "utf-8");
    return Array.from(bytes, (byte) => OWN[byte] ?? String.fromCharCode(byte)).join("");
}

/** `text` as the bytes of a PDF. */
export function textBytes(text: string): Bytes {
    if (/^[\t\n\r -~]*$/.test(text)) return toBytes(text);
    const units = Array.from({ length: text.length }, (_, at) => {
        const unit = text.charCodeAt(at);
        return Uint8Array.of(unit >> 8, unit);
    });
    return joined([toBytes(UTF_16_BIG), ...units]);
}

function decoded(bytes: Bytes, encoding: string): string {
    return new TextDecoder(encoding).decode(bytes).replace(LANGUAGE_MARKS, "");
}
