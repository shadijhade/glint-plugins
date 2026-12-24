// A message in a file of its own, as Outlook saves it (MS-OXMSG): a compound file with a stream for each long property,
// and with a folder for each person and each file.

import { type Bytes, viewOf } from "../bytes/bytes.ts";
import { textIn, textInPage } from "../bytes/charsets.ts";
import type { Source } from "../bytes/source.ts";
import { openCompound, type Storage } from "./compound.ts";
import {
    type Kept,
    type KeptFile,
    numberAt,
    OF_FILE,
    OF_MESSAGE,
    type Properties,
    upToZero,
    VALUE,
} from "./properties.ts";

export async function openMsg(source: Source): Promise<Kept> {
    const file = await openCompound(source);
    let names: Promise<ReadonlyMap<string, number>> | undefined;
    const named = async (set: number, id: number) => (await (names ??= namesIn(file))).get(`${set} ${id}`) ?? 0;
    return keptIn(file, named, BEFORE_WHOLE);
}

/** How many bytes stand before the properties in the table of a file, of a message in it, and of all others. */
const BEFORE_WHOLE = 32;
const BEFORE_MESSAGE = 24;
const BEFORE_OTHERS = 8;

async function keptIn(storage: Storage, named: Kept["named"], before: number): Promise<Kept> {
    const properties = await propertiesIn(storage, before);
    const page = properties.number(OF_MESSAGE.page);
    const folders = (name: string) =>
        Array.from(storage.storages)
            .filter(([key]) => key.startsWith(name))
            .map(([, open]) => open());
    const fileIn = async (folder: Storage): Promise<KeptFile> => {
        const inside = folder.storages.get(streamName(OF_FILE.data, VALUE.object));
        const isMessage = inside !== undefined && inside().streams.has(TABLE);
        return {
            properties: await propertiesIn(folder, BEFORE_OTHERS, page),
            message: isMessage ? () => keptIn(inside(), named, BEFORE_MESSAGE) : undefined,
        };
    };
    return {
        properties,
        named,
        people: () => Promise.all(folders("__RECIP_").map((folder) => propertiesIn(folder, BEFORE_OTHERS, page))),
        files: () => Promise.all(folders("__ATTACH_").map(fileIn)),
    };
}

/** The table has the short values itself. For the long ones there are streams. */
const TABLE = "__PROPERTIES_VERSION1.0";

const WESTERN = 1252;

async function propertiesIn(storage: Storage, before: number, pageOfMessage?: number): Promise<Properties> {
    const numbers = numbersIn(viewOf(await bytesIn(storage, TABLE)), before);
    const page = pageOfMessage ?? numbers.get(OF_MESSAGE.page) ?? WESTERN;
    const streamOf = (id: number, type: number) => storage.streams.get(streamName(id, type));
    return {
        text: async (id) => {
            const text = await streamOf(id, VALUE.text)?.bytes();
            if (text) return upToZero(textIn(text, "utf-16le"));
            const old = await streamOf(id, VALUE.oldText)?.bytes();
            return old && upToZero(textInPage(old, page));
        },
        bytes: async (id) => streamOf(id, VALUE.bytes)?.bytes(),
        number: (id) => numbers.get(id),
        sizeOf: (id) =>
            (streamOf(id, VALUE.bytes) ?? streamOf(id, VALUE.text) ?? streamOf(id, VALUE.oldText))?.size ?? 0,
    };
}

const hex = (number: number, digits: number): string => number.toString(16).toUpperCase().padStart(digits, "0");

const streamName = (id: number, type: number): string => `__SUBSTG1.0_${hex(id, 4)}${hex(type, 4)}`;

const bytesIn = async (storage: Storage, name: string): Promise<Bytes> =>
    (await storage.streams.get(name)?.bytes()) ?? new Uint8Array();

/** Each property takes 16 bytes in the table: its type, its number, what may be done with it, and its value. */
function numbersIn(table: DataView, before: number): Map<number, number> {
    const numbers = new Map<number, number>();
    for (let at = before; at + 16 <= table.byteLength; at += 16) {
        const value = numberAt(table, at + 8, table.getUint16(at, true));
        if (value !== undefined) numbers.set(table.getUint16(at + 2, true), value);
    }
    return numbers;
}

/** The numbers of the properties that have others in sets of their own, by the set and the number in it. */
async function namesIn(file: Storage): Promise<Map<string, number>> {
    const names = new Map<string, number>();
    const folder = file.storages.get("__NAMEID_VERSION1.0")?.();
    if (!folder) return names;
    const sets = viewOf(await bytesIn(folder, "__SUBSTG1.0_00020102"));
    const entries = viewOf(await bytesIn(folder, "__SUBSTG1.0_00030102"));
    for (let at = 0; at + 8 <= entries.byteLength; at += 8) {
        const kind = entries.getUint16(at + 4, true);
        // The first two sets are known to everybody, and the third one is the first in the list.
        const set = ((kind >> 1) - 3) * 16;
        // Some have a name in place of a number, and none of those is wanted here.
        if (kind % 2 > 0 || set < 0 || set + 16 > sets.byteLength) continue;
        const id = `${sets.getUint32(set, true)} ${entries.getUint32(at, true)}`;
        names.set(id, 0x8000 + entries.getUint16(at + 6, true));
    }
    return names;
}
