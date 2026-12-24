// Finds the objects of a PDF whose table is missing or wrong, by looking through the whole file.

import { latin } from "./bytes.ts";
import { objectAt, readFrom } from "./objects.ts";
import { read } from "./parse.ts";
import type { Source } from "./source.ts";
import type { Entry, Table } from "./table.ts";
import { isRef, type Dict, type Home, type Value } from "./values.ts";

/** A table that was put together from what was found. */
export interface Rebuilt extends Table {
    /** The numbers of those that have others packed into them, in the order in which they stand in the file. */
    readonly packs: ReadonlySet<number>;
}

/** Where an object begins, where a trailer does, and what says that an object is one of those that matter here. */
const MARKS =
    /(?<number>\d{1,10})[\0\t\n\f\r ]{1,9}\d{1,5}[\0\t\n\f\r ]{1,9}obj(?![a-z])|trailer|\/(?<type>ObjStm|XRef|Catalog)(?![A-Za-z])/g;

/** Longer than any of these marks. */
const LONGEST_MARK = 64;

/** What of a trailer matters. */
const KEYS = ["Root", "Info", "Encrypt", "ID"];

export async function rebuiltTable(source: Source, home: Home): Promise<Rebuilt> {
    const entries = new Map<number, Entry>();
    const packs = new Set<number>();
    const trailer: Dict = new Map();
    // What stands further behind is newer.
    const add = (newer: Value | undefined) => {
        if (!(newer instanceof Map)) return;
        for (const key of KEYS) if (newer.has(key)) trailer.set(key, newer.get(key) ?? null);
    };
    let catalog: number | undefined;
    let object = { number: 0, at: 0 };
    for await (const { at, number, type } of marksIn(source)) {
        if (number !== undefined) {
            object = { number: Number(number), at };
            entries.set(object.number, { at });
            packs.delete(object.number);
        } else if (type === "ObjStm") packs.add(object.number);
        else if (type === "Catalog") catalog = object.number;
        else if (type === "XRef") add((await objectAt(source, home, object.at))?.value);
        else add(await dictAfterWord(source, home, at));
    }
    const root = trailer.get("Root") ?? null;
    const isThere = isRef(root) && entries.has(root.number);
    if (!isThere && catalog !== undefined) trailer.set("Root", { home, number: catalog });
    return { entries, trailer, packs };
}

/** Where each mark stands in the file, and what it says. */
async function* marksIn(source: Source): AsyncGenerator<{ at: number; number?: string; type?: string }> {
    let at = 0;
    let tail = "";
    for await (const part of source.parts(0, source.size)) {
        const text = tail + latin(part);
        for (const mark of text.matchAll(MARKS)) {
            // What is all in the tail was found with the part before.
            if (mark.index + mark[0].length > tail.length) yield { at: at - tail.length + mark.index, ...mark.groups };
        }
        at += part.length;
        tail = text.slice(-LONGEST_MARK);
    }
}

function dictAfterWord(source: Source, home: Home, at: number): Promise<Dict | undefined> {
    return readFrom(source, home, at, (cursor) => {
        read(cursor);
        const dict = read(cursor);
        return dict instanceof Map ? dict : undefined;
    });
}
