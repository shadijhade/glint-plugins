// The table of a PDF that says where each object is. A file that was changed has one for each time, and the newest leads
// to the one before it. Older files have it as text, newer ones as a packed stream, and some have both.

import { integerAt, latin, type Bytes } from "./bytes.ts";
import { unpacked } from "./filters.ts";
import { lengthFrom, objectAt, readFrom, streamFrom } from "./objects.ts";
import { isWord, read, type Cursor } from "./parse.ts";
import type { Source } from "./source.ts";
import { isDict, isNumber, type Dict, type Home, type Value } from "./values.ts";

/** Where an object is: at a place in the file, or in the object `pack` with others. `null` is one that was deleted. */
export type Entry = { readonly at: number } | { readonly pack: number } | null;

export interface Table {
    /** By the numbers of the objects. */
    readonly entries: Map<number, Entry>;
    /** Leads to everything else, from `Root` on. */
    readonly trailer: Dict;
}

/** How far from the end the word can be that says where the newest table is. */
const TAIL = 4 << 10;

/** The table of a file. There is nothing when it, or one that it leads to, isn't where it should be. */
export async function readTable(source: Source, home: Home): Promise<Table | undefined> {
    const entries = new Map<number, Entry>();
    // What a newer table says of an object counts.
    const add = (older: Map<number, Entry> = new Map()) => {
        for (const [number, entry] of older) if (!entries.has(number)) entries.set(number, entry);
    };
    const seen = new Set<number>();
    let trailer: Dict | undefined;
    let at = await newestAt(source);
    while (at && !seen.has(at)) {
        seen.add(at);
        const table = (await textTableAt(source, home, at)) ?? (await packedTableAt(source, home, at));
        if (!table) return undefined;
        trailer ??= table.trailer;
        // The text of such a file calls deleted what only newer readers can find: that is in a stream beside it.
        const beside = positionIn(table.trailer, "XRefStm");
        if (beside) add((await packedTableAt(source, home, beside))?.entries);
        add(table.entries);
        at = positionIn(table.trailer, "Prev");
    }
    return trailer && { entries, trailer };
}

/** Where the newest table is, as the end of the file says. */
async function newestAt(source: Source): Promise<number | undefined> {
    const tail = latin(await source.read(Math.max(0, source.size - TAIL), TAIL));
    const [, at] = /^startxref[\0\t\n\f\r ]+(\d+)/.exec(tail.slice(tail.lastIndexOf("startxref"))) ?? [];
    return at === undefined ? undefined : Number(at);
}

function positionIn(trailer: Dict, key: string): number | undefined {
    const at = trailer.get(key) ?? null;
    return isNumber(at) ? at : undefined;
}

function textTableAt(source: Source, home: Home, at: number): Promise<Table | undefined> {
    return readFrom(source, home, at, (cursor) => (isNext("xref", cursor) ? readText(cursor) : undefined));
}

/** Reads the parts of a table, each with the number of its first object and how many there are, up to the `trailer`. */
function readText(cursor: Cursor): Table | undefined {
    const entries = new Map<number, Entry>();
    while (!isNext("trailer", cursor)) {
        const [first, count] = [read(cursor), read(cursor)];
        if (typeof first !== "number" || typeof count !== "number") return undefined;
        for (let number = first; number < first + count; number += 1) {
            const [at, , kind] = [read(cursor), read(cursor), read(cursor)];
            if (typeof at !== "number" || !isWord(kind)) return undefined;
            entries.set(number, kind.word === "n" ? { at } : null);
        }
    }
    const trailer = read(cursor);
    return trailer instanceof Map ? { entries, trailer } : undefined;
}

/** Goes past `word` if that is what comes next. */
function isNext(word: string, cursor: Cursor): boolean {
    const { at } = cursor;
    const next = read(cursor);
    if (isWord(next) && next.word === word) return true;
    cursor.at = at;
    return false;
}

async function packedTableAt(source: Source, home: Home, at: number): Promise<Table | undefined> {
    const found = await objectAt(source, home, at);
    if (!found?.start || !isDict(found.value)) return undefined;
    const { start, value: trailer } = found;
    const size = () => lengthFrom(source, start, trailer.get("Length") ?? null);
    const rows = await unpacked(streamFrom({ dict: trailer, source, start, size }));
    const widths = numbersOf(trailer.get("W"));
    if (!rows || widths.length < 3 || !(widths[0] + widths[1] + widths[2] > 0)) return undefined;
    const parts = trailer.has("Index") ? numbersOf(trailer.get("Index")) : [0, positionIn(trailer, "Size") ?? 0];
    return { entries: new Map(rowsOf(rows, widths, parts)), trailer };
}

/** The entries of a packed table, whose rows have three numbers of so many bytes each. */
function* rowsOf(rows: Bytes, [kinds, firsts, seconds]: number[], parts: number[]): Generator<[number, Entry]> {
    const width = kinds + firsts + seconds;
    let at = 0;
    for (let part = 0; part + 1 < parts.length; part += 2) {
        for (let number = parts[part]; number < parts[part] + parts[part + 1]; number += 1) {
            if (at + width > rows.length) return;
            const kind = kinds ? integerAt(rows, at, kinds) : 1;
            const first = integerAt(rows, at + kinds, firsts);
            // The third number, which place it has in the pack or how often it was deleted, tells nothing new.
            yield [number, kind === 1 ? { at: first } : kind === 2 ? { pack: first } : null];
            at += width;
        }
    }
}

function numbersOf(list: Value | undefined): number[] {
    return Array.isArray(list) && list.every(isNumber) ? list : [];
}
