// Reads a ZIP without holding more of it than what is asked for. A 3MF is one.

import { inflate, type Item } from "glint";
import { tooLarge } from "../memory.ts";
import type { Pause } from "../pause.ts";
import { say } from "../words.ts";
import { decoded } from "./text.ts";

/** A file in a ZIP. */
export interface Entry {
    readonly name: string;
    /** How many bytes it has in the ZIP. */
    readonly packed: number;
    readonly isPacked: boolean;
    /** Where its own head begins. */
    readonly at: number;
    /** How many bytes may still come of all that is in the ZIP. */
    readonly room: { left: number };
}

const [END, END_64, WAY_TO_END_64, LISTED] = [0x06054b50, 0x06064b50, 0x07064b50, 0x02014b50];

/** What stands in the place of a number that has no room there. Then it is behind the name, with 64 bits. */
const NO_ROOM = 0xffffffff;

/** The end of a ZIP has 22 bytes, and up to 65,535 of a comment. */
const LONGEST_END = 22 + 0xffff;

/** How many bytes are read at once. */
const PART = 4 << 20;

/** How many of them are unpacked at once. What comes of them can be a thousand times as long. */
const BITE = 1 << 16;

/** The most bytes that are held of a small file, which can be packed so tightly too. */
const MOST_AT_ONCE = 100 << 20;

/**
 * How many times as long as the ZIP all that is in it may be. A model gets ten times as long, and up to 145 times where
 * the same part is in it thousands of times.
 */
const MOST_TIMES = 250;

/** What a file in the ZIP is found by. A path to it can begin with a /, and have %20 where the name has a blank. */
export const keyOf = (path: string): string => decoded(path).replace(/^\//, "").toLowerCase();

/** The files in the ZIP `item`, each by its `keyOf`. */
export async function entriesOf(item: Item): Promise<Map<string, Entry>> {
    const from = Math.max(0, item.size - LONGEST_END);
    const tail = viewOf(await item.bytes(from));
    let end = tail.byteLength - 22;
    while (end >= 0 && tail.getUint32(end, true) !== END) end -= 1;
    if (end < 0) throw new Error(say("It isn't a 3MF, or its end is missing"));
    let [size, at] = [tail.getUint32(end + 12, true), tail.getUint32(end + 16, true)];
    if (end >= 20 && tail.getUint32(end - 20, true) === WAY_TO_END_64) {
        const end64 = viewOf(await item.bytes(longAt(tail, end - 12), 56));
        if (end64.getUint32(0, true) === END_64) [size, at] = [longAt(end64, 40), longAt(end64, 48)];
    }
    if (at + size > item.size) throw new Error(say("It isn't a 3MF, or its end is missing"));
    const room = { left: Math.max(MOST_AT_ONCE, item.size * MOST_TIMES) };
    const entries = new Map<string, Entry>();
    const list = viewOf(await item.bytes(at, size));
    for (let place = 0; place + 46 <= list.byteLength && list.getUint32(place, true) === LISTED;) {
        const [name, more, comment] = [28, 30, 32].map((offset) => list.getUint16(place + offset, true));
        const entry = { ...entryAt(list, place, name, more), room };
        entries.set(keyOf(entry.name), entry);
        place += 46 + name + more + comment;
    }
    return entries;
}

function entryAt(list: DataView, place: number, nameLength: number, moreLength: number): Omit<Entry, "room"> {
    const flags = list.getUint16(place + 8, true);
    const method = list.getUint16(place + 10, true);
    if (flags & 1 || (method !== 0 && method !== 8)) {
        throw new Error(say("It is packed in a way that can't be read here"));
    }
    const name = new TextDecoder().decode(new Uint8Array(list.buffer, list.byteOffset + place + 46, nameLength));
    // How large it is by itself, how large in the ZIP, and where it begins.
    let numbers = [24, 20, 42].map((offset) => list.getUint32(place + offset, true));
    const end = place + 46 + nameLength + moreLength;
    for (let more = place + 46 + nameLength; more + 4 <= end; more += 4 + list.getUint16(more + 2, true)) {
        if (list.getUint16(more, true) !== 1) continue;
        let next = more + 4;
        numbers = numbers.map((number) => (number === NO_ROOM ? longAt(list, (next += 8) - 8) : number));
    }
    const [, packed, at] = numbers;
    return { name, packed, isPacked: method === 8, at };
}

/** The bytes of an `entry`, unpacked one part after another. */
export async function* unpackedParts(item: Item, entry: Entry, pause?: Pause): AsyncGenerator<Uint8Array> {
    const packed = packedParts(item, entry, pause);
    const parts = entry.isPacked
        ? ReadableStream.from(packed).pipeThrough(new DecompressionStream("deflate-raw"))
        : packed;
    try {
        for await (const part of parts) yield counted(entry, part);
    } catch (error) {
        if (error instanceof TypeError) throw new Error(say("“{name}” in it is broken", { name: entry.name }));
        throw error;
    }
}

async function* packedParts(item: Item, entry: Entry, pause?: Pause): AsyncGenerator<Uint8Array<ArrayBuffer>> {
    const { packed } = entry;
    const begin = await beginOf(item, entry);
    for (let from = 0; from < packed; from += PART) {
        const bytes = await item.bytes(begin + from, Math.min(PART, packed - from));
        for (let at = 0; at < bytes.length; at += BITE) {
            yield bytes.subarray(at, at + BITE);
            await pause?.(Math.min(from + at + BITE, packed), packed);
        }
    }
}

/** All bytes of an `entry`, for a small one such as a picture. */
export async function unpacked(item: Item, entry: Entry): Promise<Uint8Array<ArrayBuffer>> {
    const bytes = await item.bytes(await beginOf(item, entry), entry.packed);
    return counted(entry, entry.isPacked ? inflate(bytes, { format: "raw", most: MOST_AT_ONCE }).bytes : bytes);
}

/** The same `bytes` of an entry, unless too many have come of the ZIP with them. */
function counted<Of extends Uint8Array>({ room }: Entry, bytes: Of): Of {
    room.left -= bytes.length;
    if (room.left < 0) throw tooLarge();
    return bytes;
}

/** Where the bytes of an entry begin, behind its own head. Its name can be another one there. */
async function beginOf(item: Item, { name, packed, at }: Entry): Promise<number> {
    const head = viewOf(await item.bytes(at, 30));
    const begin = at + 30 + head.getUint16(26, true) + head.getUint16(28, true);
    // A broken file can say any size, and one would read on behind its end without this.
    if (begin + packed > item.size) throw new Error(say("“{name}” in it is broken", { name }));
    return begin;
}

const viewOf = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.length);

const longAt = (view: DataView, at: number): number => Number(view.getBigUint64(at, true));
