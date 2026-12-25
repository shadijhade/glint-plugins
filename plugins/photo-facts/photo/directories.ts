// The shape that EXIF, TIFF and most raw files share: directories of entries, each with a number that says what it is.
// It is kept where every value stands, so that one can be changed while all else stays in its place.

import { integerAt, latin, type Bytes } from "./bytes.ts";
import type { Source } from "./source.ts";

/** Directories that belong together. A place that stands in one of them counts from where `source` begins. */
export interface Block {
    readonly source: Source;
    readonly isLittle: boolean;
    /** Where the first directory is. */
    readonly first: number;
}

export interface Directory {
    readonly block: Block;
    /**
     * Where it begins, and how many bytes it has up to the end of its last entry. Behind that stands where the next one
     * is, but some programs leave that out where none follows, and values begin there.
     */
    readonly at: number;
    readonly length: number;
    /** What it has, by the numbers that say what each is. */
    readonly entries: ReadonlyMap<number, Entry>;
    /** Where the next one is. It is 0 for the last. */
    readonly next: number;
}

export interface Entry {
    readonly type: number;
    /** Where its value is, and how many bytes that has. */
    readonly at: number;
    readonly length: number;
}

/** How many bytes stand before the directories: the byte order, one of these signs, and where the first of them is. */
export const HEAD = 8;

/** What stands behind the byte order: in a TIFF, in two kinds of raw files by Olympus, and in those by Panasonic. */
const SIGNS = [42, 0x4f52, 0x5352, 0x55];

/** The types of values: how many bytes each has, and how a number is read from them. */
const TYPES: Record<number, { size: number; read?(view: DataView, at: number, isLittle: boolean): number }> = {
    1: { size: 1, read: (view, at) => view.getUint8(at) },
    2: { size: 1 },
    3: { size: 2, read: (view, at, isLittle) => view.getUint16(at, isLittle) },
    4: { size: 4, read: (view, at, isLittle) => view.getUint32(at, isLittle) },
    5: { size: 8, read: (view, at, isLittle) => view.getUint32(at, isLittle) / view.getUint32(at + 4, isLittle) },
    6: { size: 1, read: (view, at) => view.getInt8(at) },
    7: { size: 1 },
    8: { size: 2, read: (view, at, isLittle) => view.getInt16(at, isLittle) },
    9: { size: 4, read: (view, at, isLittle) => view.getInt32(at, isLittle) },
    10: { size: 8, read: (view, at, isLittle) => view.getInt32(at, isLittle) / view.getInt32(at + 4, isLittle) },
    11: { size: 4, read: (view, at, isLittle) => view.getFloat32(at, isLittle) },
    12: { size: 8, read: (view, at, isLittle) => view.getFloat64(at, isLittle) },
    13: { size: 4, read: (view, at, isLittle) => view.getUint32(at, isLittle) },
    // UTF-8, since the third edition of EXIF.
    129: { size: 1 },
};

/** The entries that say where something else begins: pixels, and other directories. */
const LEADING = [0x0111, 0x0144, 0x014a, 0x0201, 0x8769, 0x8825, 0xa005];

/** The longest text that is read. */
const LONGEST = 64 << 10;

/** Finds out whether directories begin here. */
export async function blockIn(source: Source): Promise<Block | undefined> {
    const head = await source.read(0, HEAD);
    const order = latin(head.subarray(0, 2));
    const isLittle = order === "II";
    const isBlock = (isLittle || order === "MM") && SIGNS.includes(integerAt(head, 2, 2, isLittle));
    return isBlock ? { source, isLittle, first: integerAt(head, 4, 4, isLittle) } : undefined;
}

/** The directory at a place of its block. What is broken in it is as if it weren't there. */
export async function directoryAt(block: Block, at: number): Promise<Directory | undefined> {
    const { source, isLittle } = block;
    const number = (bytes: Bytes, from: number, length: number) => integerAt(bytes, from, length, isLittle);
    if (!at) return undefined;
    const start = at + 2;
    let end = number(await source.read(at, 2), 0, 2) * 12;
    const table = await source.read(start, end + 4);
    const entries = new Map<number, Entry>();
    /** Where the things begin that the entries lead to, counted from the first entry. */
    const others: number[] = [];
    const hasOther = (from: number, length: number) => others.some((other) => other >= from && other < from + length);
    /** Whether all so far are entries. In a broken file, this can be the middle of a picture. */
    let isRight = true;
    for (let from = 0; from < Math.min(end, table.length); from += 12) {
        const [tag, type] = [number(table, from, 2), number(table, from + 2, 2)];
        const size = from + 12 <= table.length ? (TYPES[type]?.size ?? 0) : 0;
        // One that says that it has more entries than it does ends before what it leads to.
        if (!size && isRight && hasOther(from, 12)) end = from;
        isRight &&= size > 0;
        const length = number(table, from + 4, 4) * size;
        // Up to four bytes stand in the entry itself, and for more of them it says where they are.
        const valueAt = length <= 4 ? start + from + 8 : number(table, from + 8, 4);
        const isThere = length > 0 && valueAt + length <= source.size;
        if (isThere && !entries.has(tag)) entries.set(tag, { type, at: valueAt, length });
        if (isThere && length > 4) others.push(valueAt - start);
        else if (LEADING.includes(tag)) others.push(number(table, from + 8, length) - start);
    }
    const length = 2 + Math.min(end, table.length);
    const hasNext = end + 4 <= table.length && !hasOther(end, 4);
    return entries.size ? { block, at, length, entries, next: hasNext ? number(table, end, 4) : 0 } : undefined;
}

/** A directory and those that follow it. A broken file can lead in a ring, so each comes once. */
export async function* directoriesFrom(block: Block, at: number): AsyncGenerator<Directory> {
    const seen = new Set<number>();
    for (let next: number | undefined = at; next && !seen.has(next);) {
        seen.add(next);
        const directory = await directoryAt(block, next);
        if (directory) yield directory;
        next = directory?.next;
    }
}

/** The first numbers that a directory has for `tag`. There are none when it doesn't say it in numbers. */
export async function numbersIn(directory: Directory | undefined, tag: number, most = 16): Promise<number[]> {
    const entry = directory?.entries.get(tag);
    const type = TYPES[entry?.type ?? 0];
    if (!directory || !entry || !type?.read) return [];
    const { size, read } = type;
    const { source, isLittle } = directory.block;
    const bytes = await source.read(entry.at, Math.min(entry.length, most * size));
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    return Array.from({ length: Math.floor(bytes.length / size) }, (_, at) => read(view, at * size, isLittle));
}

/** The number that a directory has for `tag`. A camera that doesn't know one writes 0 / 0, which is none. */
export async function numberIn(directory: Directory | undefined, tag: number): Promise<number | undefined> {
    const [number] = await numbersIn(directory, tag, 1);
    return Number.isFinite(number) ? number : undefined;
}

export async function bytesIn(directory: Directory | undefined, tag: number, most = LONGEST): Promise<Bytes> {
    const entry = directory?.entries.get(tag);
    if (!directory || !entry) return new Uint8Array();
    return directory.block.source.read(entry.at, Math.min(entry.length, most));
}
