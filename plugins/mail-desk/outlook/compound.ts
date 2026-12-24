// Compound files (MS-CFB): a file with folders and files of its own in it. Outlook keeps each message in one.

import { type Bytes, joined, standsAt, viewOf } from "../bytes/bytes.ts";
import type { Source } from "../bytes/source.ts";
import { say } from "../words.ts";

const SIGNATURE = Uint8Array.of(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);

export const isCompound = (bytes: Bytes): boolean => standsAt(bytes, SIGNATURE, 0);

export interface Stream {
    readonly size: number;
    readonly bytes: () => Promise<Bytes>;
}

/** A folder, with what is in it by names in capital letters. */
export interface Storage {
    readonly streams: ReadonlyMap<string, Stream>;
    readonly storages: ReadonlyMap<string, () => Storage>;
}

/** What the directory says about a stream or a folder. */
interface Entry {
    readonly name: string;
    readonly type: number;
    /** The number of the first thing in it, and those of the ones beside it. */
    readonly child: number;
    readonly beside: readonly [number, number];
    /** The number of the sector with its first bytes. */
    readonly first: number;
    readonly size: number;
}

const IS_STORAGE = 1;
const IS_STREAM = 2;

export async function openCompound(source: Source): Promise<Storage> {
    const start = await source.read(0, 512);
    if (start.length < 512) throw new Error(say("The message is damaged"));
    const head = viewOf(start);
    const sectors = await sectorsOf(source, head);
    const directory = viewOf(await sectors.chain(head.getUint32(48, true)));
    if (directory.byteLength < ENTRY) throw new Error(say("The message is damaged"));
    // In files with small sectors a size has four bytes, and what stands behind them means nothing.
    const entry = (number: number) => entryAt(directory, number, sectors.size > 512);
    const small = smallSectors(sectors, head, entry(0));

    // Each part of a sound file is in one stream at most. A small file in which a thousand streams are the same one would
    // take a thousand times its size in memory.
    let inStreams = 0;
    const streamOf = ({ first, size }: Entry): Stream => {
        const isSmall = size < head.getUint32(56, true);
        // Anybody can write any size.
        const most = Math.min(size, source.size);
        let isCounted = false;
        const count = (length: number) => {
            if (!isCounted) inStreams += length;
            isCounted = true;
            if (inStreams > source.size) throw new Error(say("The message is damaged"));
        };
        return {
            size: most,
            bytes: async () => (isSmall ? await small() : sectors).chain(first, most, count),
        };
    };
    // In a damaged file a folder can be in itself, or in two others. Here all is only in the first one that is opened.
    const seen = new Set<number>();
    const open = ({ child }: Entry): Storage => {
        const entries = besides(child, directory.byteLength / ENTRY, entry, seen);
        const ofType = (type: number) => entries.filter((entry) => entry.type === type);
        return {
            streams: new Map(ofType(IS_STREAM).map((entry) => [entry.name, streamOf(entry)])),
            storages: new Map(ofType(IS_STORAGE).map((entry) => [entry.name, once(() => open(entry))])),
        };
    };
    return open(entry(0));
}

function once(open: () => Storage): () => Storage {
    let storage: Storage | undefined;
    return () => (storage ??= open());
}

/** Pieces of a file, all of one size, and which one of them comes behind which. */
interface Sectors {
    readonly size: number;
    /**
     * The bytes in the sectors from the `first` on, but no more than the `length`. How many there are in those sectors is
     * said before they are read.
     */
    readonly chain: (first: number, length?: number, before?: (count: number) => void) => Promise<Bytes>;
}

async function sectorsOf(source: Source, head: DataView): Promise<Sectors> {
    const size = 2 ** head.getUint16(30, true);
    if (size !== 512 && size !== 4096) throw new Error(say("The message is damaged"));
    const count = Math.ceil(source.size / size);
    const read = (first: number, count: number) => source.read((first + 1) * size, count * size);
    const places = await tablePlaces(head, size / 4, count, read);
    const tables = new Map<number, DataView>();

    /** The number of the sector behind this one. The table has it, which is in pieces in sectors itself. */
    const behind = async (number: number): Promise<number> => {
        const place = Math.floor((number * 4) / size);
        let table = tables.get(place);
        if (!table) {
            table = viewOf(await read(places[place] ?? count, 1));
            tables.set(place, table);
        }
        return numberAt(table, number - (place * size) / 4);
    };
    const chain: Sectors["chain"] = async (first, length = Infinity, before) => {
        const most = Math.min(count, Math.ceil(length / size));
        // Sectors that stand one behind another are read at once.
        const runs: { first: number; count: number }[] = [];
        let done = 0;
        for (let number = first; done < most && number < count; done += 1) {
            const run = runs.at(-1);
            if (run && run.first + run.count === number) run.count += 1;
            else runs.push({ first: number, count: 1 });
            number = await behind(number);
        }
        before?.(done * size);
        const parts: Bytes[] = [];
        for (const { first, count } of runs) parts.push(await read(first, count));
        return joined(parts).subarray(0, length);
    };
    return { size, chain };
}

/** Which sectors the table is in. The head has the numbers of the first ones, and those of long files go on elsewhere. */
async function tablePlaces(
    head: DataView,
    inSector: number,
    count: number,
    read: (first: number, count: number) => Promise<Bytes>,
): Promise<number[]> {
    const places = Array.from({ length: 109 }, (_, at) => numberAt(head, 19 + at));
    let next = head.getUint32(68, true);
    while (next < count && places.length < count) {
        const more = viewOf(await read(next, 1));
        for (let at = 0; at < inSector - 1; at += 1) places.push(numberAt(more, at));
        next = numberAt(more, inSector - 1);
    }
    return places;
}

/** The number of no sector: a chain ends with it. */
const NONE = 0xffffffff;

const numberAt = (numbers: DataView, at: number): number =>
    (at + 1) * 4 <= numbers.byteLength ? numbers.getUint32(at * 4, true) : NONE;

const SMALL = 64;

/** Short streams are in sectors of 64 bytes, which stand in a stream of their own: that of the `root`. */
function smallSectors(sectors: Sectors, head: DataView, root: Entry): () => Promise<Sectors> {
    const load = async (): Promise<Sectors> => {
        const table = viewOf(await sectors.chain(head.getUint32(60, true)));
        const bytes = await sectors.chain(root.first, root.size);
        const chain: Sectors["chain"] = async (first, length = Infinity, before) => {
            const parts: Bytes[] = [];
            const most = Math.ceil(Math.min(length, bytes.length) / SMALL);
            for (let number = first; parts.length < most && number !== NONE; number = numberAt(table, number)) {
                parts.push(bytes.subarray(number * SMALL, (number + 1) * SMALL));
            }
            before?.(parts.length * SMALL);
            return joined(parts).subarray(0, length);
        };
        return { size: SMALL, chain };
    };
    let loaded: Promise<Sectors> | undefined;
    return () => (loaded ??= load());
}

/** How many bytes the directory has for each stream and folder. */
const ENTRY = 128;

function entryAt(directory: DataView, number: number, isLarge: boolean): Entry {
    const at = number * ENTRY;
    const letters = Math.min(directory.getUint16(at + 64, true) / 2 - 1, 31);
    const codes = Array.from({ length: Math.max(letters, 0) }, (_, index) => directory.getUint16(at + index * 2, true));
    return {
        name: String.fromCharCode(...codes).toUpperCase(),
        type: directory.getUint8(at + 66),
        beside: [directory.getUint32(at + 68, true), directory.getUint32(at + 72, true)],
        child: directory.getUint32(at + 76, true),
        first: directory.getUint32(at + 116, true),
        size: directory.getUint32(at + 120, true) + (isLarge ? directory.getUint32(at + 124, true) * 2 ** 32 : 0),
    };
}

/** All that is in the same folder as the `first`, by names. It is a tree there, and what was `seen` isn't in it again. */
function besides(first: number, count: number, entryAt: (number: number) => Entry, seen: Set<number>): Entry[] {
    const found: Entry[] = [];
    const waiting = [first];
    for (let number = waiting.pop(); number !== undefined; number = waiting.pop()) {
        if (seen.has(number) || number + 1 > count) continue;
        seen.add(number);
        const entry = entryAt(number);
        found.push(entry);
        waiting.push(...entry.beside);
    }
    return found.sort((one, other) => (one.name < other.name ? -1 : 1));
}
