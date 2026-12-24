// Writes a ZIP: a 3MF is one.

import { crcOf } from "./crc.ts";

/** A file that goes into a ZIP: its name, and its bytes one part after another. */
export interface NewEntry {
    readonly name: string;
    readonly parts: AsyncIterable<Uint8Array<ArrayBuffer>> | Iterable<Uint8Array<ArrayBuffer>>;
}

type Field = readonly [size: 2 | 4, value: number];

/** What a reader has to know, no options, packed by "deflate", and the first of January 1980 as the date of all. */
const FIRST: readonly Field[] = [
    [2, 20],
    [2, 0],
    [2, 8],
    [2, 0],
    [2, (1 << 5) | 1],
];

/** The bytes of a ZIP with these files in it. Only the one that is packed now is held in memory. */
export async function* zipOf(entries: readonly NewEntry[]): AsyncGenerator<Uint8Array<ArrayBuffer>> {
    const list: Uint8Array<ArrayBuffer>[] = [];
    let at = 0;
    for (const { name, parts } of entries) {
        let [size, crc] = [0, 0];
        const counted = async function* () {
            for await (const part of parts) {
                size += part.length;
                crc = crcOf(part, crc);
                yield part;
            }
        };
        const stream = ReadableStream.from(counted()).pipeThrough(new CompressionStream("deflate-raw"));
        const packed = await Array.fromAsync(stream);
        const packedSize = sizeOf(packed);
        const text = new TextEncoder().encode(name);
        const facts: Field[] = [...FIRST, [4, crc], [4, packedSize], [4, size], [2, text.length], [2, 0]];
        yield bytesOf([4, 0x04034b50], ...facts);
        yield text;
        yield* packed;
        // In the list: no comment, on the first disk, no attributes, and where the file begins.
        list.push(bytesOf([4, 0x02014b50], [2, 20], ...facts, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]), text);
        at += 30 + text.length + packedSize;
    }
    yield* list;
    const count = entries.length;
    yield bytesOf([4, 0x06054b50], [2, 0], [2, 0], [2, count], [2, count], [4, sizeOf(list)], [4, at], [2, 0]);
}

const sizeOf = (parts: readonly Uint8Array[]): number => parts.reduce((sum, { length }) => sum + length, 0);

/** Numbers as bytes, the lowest first. */
function bytesOf(...fields: readonly Field[]): Uint8Array<ArrayBuffer> {
    const bytes = new Uint8Array(fields.reduce((sum, [size]) => sum + size, 0));
    const view = new DataView(bytes.buffer);
    let at = 0;
    for (const [size, value] of fields) {
        if (size === 2) view.setUint16(at, value, true);
        else view.setUint32(at, value, true);
        at += size;
    }
    return bytes;
}
