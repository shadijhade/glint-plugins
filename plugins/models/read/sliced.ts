// The picture of a print that slicers put into its G-code, for the display of the printer. It is there in several sizes.

import type { Item } from "glint";

/** One of them, as the bytes of a PNG or a JPEG, and how many pixels wide it is. */
interface Sliced {
    readonly width: number;
    readonly bytes: () => Uint8Array<ArrayBuffer>;
}

/** They stand in the first part of a file, which can have hundreds of megabytes. */
const FIRST = 2 << 20;

/** The least width that is worth a look. Some are for a corner of a display, and have 16 pixels. */
const LEAST = 96;

/** Where they are in a text: `; thumbnail begin 300x300 12000`, the file in Base64, and an end like that. */
const WRITTEN = /^; thumbnail(?:_JPG)? begin (\d+)x\d+ \d+$([^]*?)^; thumbnail(?:_JPG)? end$/gm;

/** What a binary G-code begins with, and how long its head is. */
const [BINARY, HEAD] = ["GCDE", 10];

/** The kinds of its blocks that count here: the moves, which come last, and a picture. */
const [MOVES, PICTURE] = [1, 5];

/** The formats of a picture that is no PNG and no JPEG begin with this number. */
const OTHERS = 2;

/** The bytes of the picture in the G-code `item` that is best for `size` pixels each way. */
export async function slicedIn(item: Item, size: number): Promise<Uint8Array<ArrayBuffer> | undefined> {
    const bytes = await item.bytes(0, FIRST);
    const text = new TextDecoder("latin1").decode(bytes);
    const all = text.startsWith(BINARY) ? packedIn(bytes) : writtenIn(text);
    const widest = [...all].filter(({ width }) => width >= LEAST).sort((one, other) => one.width - other.width);
    return (widest.find(({ width }) => width >= size) ?? widest.at(-1))?.bytes();
}

function* writtenIn(text: string): Generator<Sliced> {
    for (const [, width, lines] of text.matchAll(WRITTEN)) {
        yield { width: Number(width), bytes: () => Uint8Array.fromBase64(lines.replaceAll(/[;\s]/g, "")) };
    }
}

/** Goes from block to block, of which each says what it is and how long. */
function* packedIn(bytes: Uint8Array<ArrayBuffer>): Generator<Sliced> {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    const isChecked = view.getUint16(8, true) !== 0;
    for (let at = HEAD; at + 14 <= bytes.length;) {
        const kind = view.getUint16(at, true);
        if (kind === MOVES) return;
        const isPacked = view.getUint16(at + 2, true) !== 0;
        const length = view.getUint32(at + (isPacked ? 8 : 4), true);
        const about = at + (isPacked ? 12 : 8);
        const begin = about + (kind === PICTURE ? 6 : 2);
        const end = begin + length;
        if (kind === PICTURE && !isPacked && view.getUint16(about, true) < OTHERS && end <= bytes.length) {
            yield { width: view.getUint16(about + 2, true), bytes: () => bytes.slice(begin, end) };
        }
        at = end + (isChecked ? 4 : 0);
    }
}
