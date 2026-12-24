// Makes files as Outlook writes them: compound files (MS-CFB), messages in them (MS-OXMSG), and "winmail.dat" (MS-OXTNEF).

import { type Bytes, bytesOf, fromCharacters, joined, viewOf } from "../bytes/bytes.ts";

/** A folder in a compound file: what is in it, by names. */
export interface Folder {
    readonly [name: string]: Bytes | Folder;
}

const END = 0xfffffffe;
const NONE = 0xffffffff;
const IS_TABLE = 0xfffffffd;
const IS_PLACES = 0xfffffffc;

const padded = (bytes: Bytes, size: number): Bytes =>
    joined([bytes, new Uint8Array((size - (bytes.length % size)) % size)]);

const numbers = (values: readonly number[]): Bytes => {
    const view = new DataView(new ArrayBuffer(values.length * 4));
    for (const [at, value] of values.entries()) view.setUint32(at * 4, value, true);
    return new Uint8Array(view.buffer);
};

/** Puts pieces of one size behind one another, and keeps the number of the piece behind each of them. */
function shelfOf(size: number) {
    const pieces: Bytes[] = [];
    const behind: number[] = [];
    const put = (bytes: Bytes): number => {
        if (bytes.length === 0) return END;
        const first = behind.length;
        const count = Math.ceil(bytes.length / size);
        pieces.push(padded(bytes, size));
        for (let at = 1; at < count; at += 1) behind.push(first + at);
        behind.push(END);
        return first;
    };
    return { pieces, behind, put };
}

interface Entry {
    readonly name: string;
    readonly type: number;
    first: number;
    size: number;
    child: number;
    /** The number of the next thing in the same folder. */
    next: number;
}

/** A compound file with this in it, and with sectors of 512 or of 4,096 bytes. */
export function compound(root: Folder, size = 512): Bytes {
    const sectors = shelfOf(size);
    const small = shelfOf(64);
    const entries: Entry[] = [];
    const add = (name: string, content: Bytes | Folder, type: number): number => {
        const entry: Entry = { name, type, first: 0, size: 0, child: NONE, next: NONE };
        const number = entries.push(entry) - 1;
        if (content instanceof Uint8Array) {
            entry.size = content.length;
            entry.first = (content.length < 4096 ? small : sectors).put(content);
            return number;
        }
        for (const [name, inside] of Object.entries(content).reverse()) {
            const child = add(name, inside, inside instanceof Uint8Array ? 2 : 1);
            entries[child].next = entry.child;
            entry.child = child;
        }
        return number;
    };
    add("Root Entry", root, 5);
    const inSmall = joined(small.pieces);
    entries[0].size = inSmall.length;
    entries[0].first = sectors.put(inSmall);
    const smallTable = sectors.put(numbers(small.behind));
    const directory = sectors.put(padded(joined(entries.map(entryBytes)), size));
    const { places, morePlaces } = putTable(sectors, size);
    const head = new Uint8Array(size);
    head.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    const view = viewOf(head);
    view.setUint16(26, size === 512 ? 3 : 4, true);
    view.setUint16(28, 0xfffe, true);
    view.setUint16(30, Math.log2(size), true);
    view.setUint16(32, 6, true);
    const about = [places.length, directory, 0, 4096, smallTable, 1, morePlaces, 0];
    head.set(numbers(about), 44);
    head.set(numbers(Array.from({ length: 109 }, (_, at) => places[at] ?? NONE)), 76);
    return joined([head, ...sectors.pieces]);
}

/** Adds the table of what is behind each sector, and where its pieces are if the head has no room for that. */
function putTable({ behind, pieces }: ReturnType<typeof shelfOf>, size: number) {
    const inSector = size / 4;
    const first = behind.length;
    let count = 0;
    let more = 0;
    while (first + count + more > count * inSector) {
        count += 1;
        more = Math.ceil(Math.max(0, count - 109) / (inSector - 1));
    }
    const places = Array.from({ length: count }, (_, at) => first + at);
    for (const _ of places) behind.push(IS_TABLE);
    for (let at = 0; at < more; at += 1) behind.push(IS_PLACES);
    while (behind.length < count * inSector) behind.push(NONE);
    pieces.push(numbers(behind));
    for (let at = 0; at < more; at += 1) {
        const others = places.slice(109 + at * (inSector - 1)).slice(0, inSector - 1);
        while (others.length < inSector - 1) others.push(NONE);
        pieces.push(numbers([...others, at + 1 < more ? first + count + at + 1 : END]));
    }
    return { places, morePlaces: more > 0 ? first + count : END };
}

function entryBytes({ name, type, first, size, child, next }: Entry): Bytes {
    const bytes = new Uint8Array(128);
    bytes.set(utf16(name));
    const view = viewOf(bytes);
    view.setUint16(64, name.length * 2 + 2, true);
    view.setUint8(66, type);
    bytes.set(numbers([NONE, next, child]), 68);
    bytes.set(numbers([first, size]), 116);
    return bytes;
}

const utf16 = (text: string): Bytes =>
    joined(
        Array.from({ length: text.length }, (_, at) => Uint8Array.of(text.charCodeAt(at), text.charCodeAt(at) >> 8)),
    );

/**
 * A property by its number and the type of its value, as Microsoft writes them: `[0x0037001f, "Offer"]`. Moments are in
 * milliseconds since 1970, and an old text is one with a character for each of its bytes.
 */
export type Property = readonly [tag: number, value: string | number | Bytes];

const typeOf = (tag: number): number => tag & 0xffff;

/** What stands for the value: 8 bytes in a table, or as many as there are of a text or a file. */
function valueBytes([tag, value]: Property): Bytes {
    if (value instanceof Uint8Array) return value;
    if (typeof value === "string") return typeOf(tag) === 0x1f ? utf16(value) : fromCharacters(value);
    const bytes = new Uint8Array(8);
    if (typeOf(tag) === 0x40) viewOf(bytes).setBigUint64(0, BigInt(value + 11_644_473_600_000) * 10_000n, true);
    else if (typeOf(tag) === 0x05) viewOf(bytes).setFloat64(0, value, true);
    else viewOf(bytes).setInt32(0, value, true);
    return bytes;
}

const hex = (tag: number): string => tag.toString(16).toUpperCase().padStart(8, "0");

/** Properties as a folder has them. `before` says how many bytes stand before their table: 32, 24 or 8. */
export function folderOf(before: number, properties: readonly Property[], others: Folder = {}): Folder {
    const table = [new Uint8Array(before)];
    const streams: Record<string, Bytes> = {};
    for (const [tag, value] of properties) {
        const bytes = valueBytes([tag, value]);
        const isLong = typeof value !== "number";
        if (isLong) streams[`__substg1.0_${hex(tag)}`] = bytes;
        table.push(numbers([tag, 6]), isLong ? numbers([bytes.length, 0]) : bytes);
    }
    return { "__properties_version1.0": joined(table), ...streams, ...others };
}

interface Parts {
    readonly people?: readonly (readonly Property[])[];
    /** Files, each with a message in it if it is one. */
    readonly files?: readonly (readonly [readonly Property[], Folder?])[];
    /** Properties with a number in a set. The first of them is 0x8000 in the message, and the others follow. */
    readonly named?: readonly (readonly [set: number, id: number])[];
}

/** The folder of a message. That of a whole file has 32 bytes before its properties, and of one in another 24. */
export function message(properties: readonly Property[], { people = [], files = [], named }: Parts = {}, before = 32) {
    const others: Record<string, Folder> = {};
    for (const [at, one] of people.entries()) others[`__recip_version1.0_#${hex(at)}`] = folderOf(8, one);
    for (const [at, [about, inside]] of files.entries()) {
        const content = inside && { "__substg1.0_3701000D": inside };
        others[`__attach_version1.0_#${hex(at)}`] = folderOf(8, about, content);
    }
    if (named) others["__nameid_version1.0"] = namesOf(named);
    return folderOf(before, properties, others);
}

function namesOf(named: readonly (readonly [set: number, id: number])[]): Folder {
    const sets = Array.from(new Set(named.map(([set]) => set)));
    return {
        "__substg1.0_00020102": joined(sets.map((set) => numbers([set, 0, 0xc0, 0x46000000]))),
        "__substg1.0_00030102": joined(
            named.map(([set, id], at) => numbers([id, ((sets.indexOf(set) + 3) << 1) | (at << 16)])),
        ),
        "__substg1.0_00040102": new Uint8Array(),
    };
}

/** RTF that isn't packed, as Outlook can keep it too. */
export const unpackedRtf = (text: string): Bytes =>
    joined([numbers([text.length + 12, text.length]), bytesOf("MELA"), numbers([0]), fromCharacters(text)]);

/** A "winmail.dat" of these parts, each with its number. */
export function winmail(...parts: readonly (readonly [id: number, bytes: Bytes])[]): Bytes {
    const written = parts.flatMap(([id, bytes]) => {
        const sum = bytes.reduce((sum, byte) => (sum + byte) & 0xffff, 0);
        const isOfFile = id === 0x9002 || id === 0x9005 || id === 0x800f || id === 0x8010;
        return [
            Uint8Array.of(isOfFile ? 2 : 1),
            numbers([id | 0x60000]),
            numbers([bytes.length]),
            bytes,
            Uint8Array.of(sum, sum >> 8),
        ];
    });
    return joined([numbers([0x223e9f78]), Uint8Array.of(1, 0), ...written]);
}

/** Properties as "winmail.dat" has them. */
export function packedProperties(properties: readonly Property[]): Bytes {
    const written = properties.flatMap(([tag, value]) => {
        const bytes = valueBytes([tag, value]);
        const isLong = [0x0d, 0x1e, 0x1f, 0x102].includes(typeOf(tag));
        const isShort = [0x02, 0x03, 0x0b].includes(typeOf(tag));
        return isLong
            ? [numbers([tag, 1, bytes.length]), padded(bytes, 4)]
            : [numbers([tag]), bytes.slice(0, isShort ? 4 : 8)];
    });
    return joined([numbers([properties.length]), ...written]);
}
