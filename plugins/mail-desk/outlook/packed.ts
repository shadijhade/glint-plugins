// The text with its look as Outlook keeps it: RTF, packed in a way of its own (MS-OXRTFCP).

import { type Bytes, bytesOf, viewOf } from "../bytes/bytes.ts";

/** The packed text can refer to these words from its start on, as nearly each text has them. */
const KNOWN = bytesOf(
    "{\\rtf1\\ansi\\mac\\deff0\\deftab720{\\fonttbl;}{\\f0\\fnil \\froman \\fswiss \\fmodern \\fscript \\fdecor MS Sans SerifSymbol" +
        "ArialTimes New RomanCourier{\\colortbl\\red0\\green0\\blue0\r\n\\par \\pard\\plain\\f0\\fs20\\b\\i\\u\\tab\\tx",
);

const PACKED = 0x75465a4c;
const PLAIN = 0x414c454d;

/** How far back the packed text can refer. */
const WINDOW = 4096;

/** The most bytes that are unpacked. It is a text, and nobody writes one of 64 MB. */
const MOST = 2 ** 26;

/** The RTF in the bytes, or nothing if they are no such text. */
export function unpackRtf(packed: Bytes): Bytes | undefined {
    if (packed.length < 16) return undefined;
    const head = viewOf(packed);
    const size = Math.min(head.getUint32(4, true), MOST);
    const content = packed.subarray(16);
    if (head.getUint32(8, true) === PLAIN) return content.subarray(0, size);
    if (head.getUint32(8, true) !== PACKED) return undefined;
    // Eight references take 17 bytes and stand for 17 letters each. So more than this can't come out.
    const text = new Uint8Array(KNOWN.length + Math.min(size, content.length * 8));
    text.set(KNOWN);
    let end = KNOWN.length;
    let at = 0;
    while (at < content.length && end < text.length) {
        // Each bit of the first byte says what one of the next eight things is: a letter, or a reference.
        const kinds = content[at];
        at += 1;
        for (let bit = 0; bit < 8 && at < content.length; bit += 1) {
            if (!(kinds & (1 << bit))) {
                text[end] = content[at];
                end += 1;
                at += 1;
                continue;
            }
            const reference = (content[at] << 8) | (content[at + 1] ?? 0);
            at += 2;
            const place = reference >> 4;
            // A reference to where the next letter will be is the end.
            if (place === end % WINDOW) return text.subarray(KNOWN.length, end);
            const from = end - ((end - place + WINDOW) % WINDOW);
            for (let index = 0; index < (reference & 15) + 2; index += 1) text[end + index] = text[from + index] ?? 0;
            end += (reference & 15) + 2;
        }
    }
    return text.subarray(KNOWN.length, Math.min(end, text.length));
}
