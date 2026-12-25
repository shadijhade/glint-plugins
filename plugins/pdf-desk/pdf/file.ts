// An open PDF: gives its objects, wherever and however they stand in the file, and mends its table when that is wrong.

import type { Item } from "glint";
import { say } from "../words.ts";
import { latin, type Bytes } from "./bytes.ts";
import { unpacked } from "./filters.ts";
import { lockOf, type Lock } from "./lock.ts";
import { remembering } from "./memory.ts";
import { lengthFrom, objectAt, streamFrom, type Found } from "./objects.ts";
import { pagesOf, type Page } from "./pages.ts";
import { isWord, read } from "./parse.ts";
import { rebuiltTable } from "./repair.ts";
import { sourceOf, type Source } from "./source.ts";
import { readTable, type Table } from "./table.ts";
import { dictIn, isDict, isName, isRef, isStream, isText, listIn, nameIn, numberIn, resolved } from "./values.ts";
import type { Dict, Home, Value } from "./values.ts";

/** How many objects are kept, and how many of those that have others packed into them. */
const MOST_OBJECTS = 20_000;
const MOST_PACKS = 16;

/** How far from the beginning of the file a PDF may begin. */
const HEAD = 1024;

/** What is wrong with a file that can't be read, as the person reads it. */
export class Unreadable extends Error {}

export async function openPdf(item: Item): Promise<Pdf> {
    if (!item.size) throw new Unreadable(say("“{name}” is empty", { name: item }));
    const begins = latin(await item.bytes(0, HEAD)).indexOf("%PDF-");
    if (begins < 0) throw new Unreadable(say("“{name}” is no PDF", { name: item }));
    // When something stands before the PDF, some programs count from there and others from the file's beginning.
    for (const start of new Set([begins, 0])) {
        const pdf = new Pdf(item, sourceOf(item, start));
        if (await pdf.opens()) return pdf;
    }
    const pdf = new Pdf(item, sourceOf(item));
    if (await pdf.opensWithoutTable()) return pdf;
    throw new Unreadable(say("“{name}” is broken: there is no page left in it", { name: item }));
}

export class Pdf implements Home {
    readonly item: Item;
    /** What stands above everything else: where the catalog is, and what the file says of itself. */
    trailer: Dict = new Map();
    /** What leads to all that is in the document. */
    catalog: Dict = new Map();
    pages: Page[] = [];
    /** The numbers of the objects that only hold the pages together. */
    branches: ReadonlySet<number> = new Set();
    readonly #source: Source;
    #table: Table = { entries: new Map(), trailer: this.trailer };
    #rebuilding: Promise<void> | undefined;
    #areLoose = false;
    #lock: Lock | undefined;
    #objects = remembering(MOST_OBJECTS, (number: number) => this.#load(number));
    #packs = remembering(MOST_PACKS, (number: number) => this.#unpack(number));

    constructor(item: Item, source: Source) {
        this.item = item;
        this.#source = source;
    }

    /** Whether its author had locked it against changes. */
    get isLocked(): boolean {
        return this.#lock !== undefined;
    }

    /**
     * Whether its table was missing or wrong, as when its end was cut off, or the tree of its pages. More of it may be
     * gone then.
     */
    get isBroken(): boolean {
        return this.#rebuilding !== undefined || this.#areLoose;
    }

    /** Reads the table and finds the pages. Whether there are any. */
    async opens(): Promise<boolean> {
        const table = await readTable(this.#source, this);
        if (!table) return false;
        await this.#uses(table);
        return this.#hasPages();
    }

    /** The same for a file whose table is missing or wrong. */
    async opensWithoutTable(): Promise<boolean> {
        await this.#rebuilt();
        return this.#hasPages();
    }

    object(number: number): Promise<Value> {
        return this.#objects(number);
    }

    /** The numbers of all objects, whether something leads to them or not. */
    numbers(): Iterable<number> {
        return this.#table.entries.keys();
    }

    async #hasPages(): Promise<boolean> {
        this.catalog = (await dictIn(this.trailer, "Root")) ?? new Map();
        ({ pages: this.pages, branches: this.branches, areLoose: this.#areLoose } = await pagesOf(this));
        return this.pages.length > 0;
    }

    async #uses(table: Table): Promise<void> {
        this.#table = table;
        this.trailer = table.trailer;
        this.#objects = remembering(MOST_OBJECTS, (number: number) => this.#load(number));
        this.#packs = remembering(MOST_PACKS, (number: number) => this.#unpack(number));
        const encrypt = await dictIn(table.trailer, "Encrypt");
        if (!encrypt || this.#lock) return;
        if ((await nameIn(encrypt, "Filter")) !== "Standard") {
            const sentence = "“{name}” is locked, and only the program that locked it can open it";
            throw new Unreadable(say(sentence, { name: this.item }));
        }
        const [id = null] = await listIn(table.trailer, "ID");
        this.#lock = await lockOf(encrypt, isText(id) ? id : new Uint8Array());
        if (!this.#lock) {
            throw new Unreadable(say("“{name}” is locked with a password. Unlock it first", { name: this.item }));
        }
    }

    /** Waits until the table is made anew from what is in the file. That is done once. */
    #rebuilt(): Promise<void> {
        return (this.#rebuilding ??= this.#rebuild());
    }

    async #rebuild(): Promise<void> {
        const { entries, trailer, packs, catalog } = await rebuiltTable(this.#source, this);
        await this.#uses({ entries, trailer });
        let last = catalog;
        for (const pack of packs) {
            const place = entries.get(pack);
            if (!place || !("at" in place)) continue;
            for (const [number, value] of await this.#packs(pack)) {
                const entry = entries.get(number);
                // What stands further behind is newer, and so are the packs that come later. The last can be cut off.
                if (value === null || (entry && "at" in entry && entry.at > place.at)) continue;
                entries.set(number, { pack });
                if (isCatalog(value) && !(last && last.at > place.at)) last = { number, at: place.at };
            }
        }
        const root = trailer.get("Root") ?? null;
        const isThere = isRef(root) && entries.has(root.number);
        if (!isThere && last) trailer.set("Root", { home: this, number: last.number });
    }

    async #load(number: number): Promise<Value> {
        const entry = this.#table.entries.get(number);
        if (!entry) return null;
        if ("pack" in entry) return (await this.#packs(entry.pack)).get(number) ?? null;
        // It may have been made anew by the time that the object is read.
        const isRebuilt = this.#rebuilding !== undefined;
        const found = await objectAt(this.#source, this, entry.at);
        if (found?.number === number) return this.#opened(found);
        if (isRebuilt) return null;
        await this.#rebuilt();
        return this.#load(number);
    }

    /** What an object is once it is unlocked, if the file is locked. */
    async #opened({ number, generation, value, start }: Found): Promise<Value> {
        const opener = this.#lock?.(number, generation);
        const open = opener ? await withTexts(value, (text) => opener.text(text)) : value;
        if (start === undefined || !isDict(open)) return open;
        const size = async () => lengthFrom(this.#source, start, await this.#lengthIn(open));
        const standing = { dict: open, source: this.#source, start, size };
        return opener ? opener.stream(standing) : streamFrom(standing);
    }

    /** How long a stream says it is. Its length can be an object of its own. */
    async #lengthIn(dict: Dict): Promise<Value> {
        const length = dict.get("Length") ?? null;
        if (!isRef(length)) return length;
        // A pack whose length is in a pack would wait for itself.
        const entry = this.#table.entries.get(length.number);
        const isPack = (await nameIn(dict, "Type")) === "ObjStm";
        return isPack && entry && "pack" in entry ? null : resolved(length);
    }

    /** The objects that are packed into the one with this number, by their own. */
    async #unpack(number: number): Promise<Map<number, Value>> {
        const objects = new Map<number, Value>();
        const entry = this.#table.entries.get(number);
        const pack = entry && "at" in entry ? await this.object(number) : null;
        const bytes = isStream(pack) ? await unpacked(pack) : undefined;
        if (!isStream(pack) || !bytes) return objects;
        const first = (await numberIn(pack.dict, "First")) ?? 0;
        const count = (await numberIn(pack.dict, "N")) ?? 0;
        const heads = { bytes, at: 0, home: this };
        while (objects.size < count) {
            const [number, at] = [read(heads), read(heads)];
            if (typeof number !== "number" || typeof at !== "number") break;
            const value = read({ bytes, at: first + at, home: this }) ?? null;
            objects.set(number, isWord(value) ? null : value);
        }
        return objects;
    }
}

/** Whether it says of itself that it leads to all else in a document. */
function isCatalog(value: Value): boolean {
    const type = isDict(value) ? (value.get("Type") ?? null) : null;
    return isName(type) && type.name === "Catalog";
}

/** `value` with each text in it changed. */
async function withTexts(value: Value, change: (text: Bytes) => Promise<Bytes>): Promise<Value> {
    if (isText(value)) return change(value);
    if (Array.isArray(value)) return Promise.all(value.map((item) => withTexts(item, change)));
    if (!isDict(value)) return value;
    const entries = [...value].map(async ([key, item]) => [key, await withTexts(item, change)] as const);
    return new Map(await Promise.all(entries));
}
