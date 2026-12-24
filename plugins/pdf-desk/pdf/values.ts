// What a PDF is made of: its values, as the reader gives them and the writer takes them.

import type { Bytes } from "./bytes.ts";

/** A value of a PDF. A text is its bytes: what they say depends on where it stands. */
export type Value = null | boolean | number | Bytes | Name | Ref | Value[] | Dict | Stream;

/** A name, as `/Page`. Each of its characters is one byte. */
export interface Name {
    readonly name: string;
}

/** Stands for an object, as `12 0 R`. It knows whose object that is, so values of several files can stand together. */
export interface Ref {
    readonly home: Home;
    readonly number: number;
}

/** What has objects: a file, or a document that is to be written. */
export interface Home {
    /** The object with this number. One that isn't there is `null`: PDF has it so. */
    object(number: number): Promise<Value>;
}

export type Dict = Map<string, Value>;

/** A dictionary with bytes behind it: a picture, a font, what is drawn on a page. */
export interface Stream {
    readonly dict: Dict;
    /** How many bytes there are, packed as the filters in `dict` say. */
    size(): Promise<number>;
    /** These bytes, one part after another. */
    parts(): AsyncIterable<Bytes> | Iterable<Bytes>;
}

/** A map by references. Two of them are the same when they stand for the same object. */
export class RefMap<Held> {
    readonly #homes = new Map<Home, Map<number, Held>>();

    get({ home, number }: Ref): Held | undefined {
        return this.#homes.get(home)?.get(number);
    }

    set({ home, number }: Ref, held: Held): void {
        const own = this.#homes.get(home) ?? new Map<number, Held>();
        this.#homes.set(home, own.set(number, held));
    }
}

/** How many references can lead from one to the next. There is hardly ever a second, but a broken file can have a ring. */
const MOST_STEPS = 20;

export const isDict = (value: Value): value is Dict => value instanceof Map;
export const isText = (value: Value): value is Bytes => value instanceof Uint8Array;
export const isNumber = (value: Value): value is number => typeof value === "number";
export const isName = (value: Value): value is Name => isObject(value) && "name" in value;
export const isRef = (value: Value): value is Ref => isObject(value) && "home" in value;
export const isStream = (value: Value): value is Stream => isObject(value) && "parts" in value;

export const nameOf = (name: string): Name => ({ name });

/** A dictionary from the keys and values of an object. */
export const dictWith = (entries: Record<string, Value>): Dict => new Map(Object.entries(entries));

export function streamOf(dict: Dict, bytes: Bytes): Stream {
    return { dict, size: async () => bytes.length, parts: () => [bytes] };
}

/** `value`, or the object that it stands for. */
export async function resolved(value: Value | undefined): Promise<Value> {
    for (let steps = 0; steps < MOST_STEPS; steps += 1) {
        if (value === undefined || !isRef(value)) return value ?? null;
        value = await value.home.object(value.number);
    }
    return null;
}

/** Looks up what stands in a dictionary by a key. There is nothing when that is of another kind. */
function finds<Kind extends Value>(is: (value: Value) => value is Kind) {
    return async (dict: Dict | undefined, key: string): Promise<Kind | undefined> => {
        const value = await resolved(dict?.get(key));
        return is(value) ? value : undefined;
    };
}

export const dictIn = finds(isDict);
export const numberIn = finds(isNumber);
export const textIn = finds(isText);
export const streamIn = finds(isStream);

export async function nameIn(dict: Dict | undefined, key: string): Promise<string | undefined> {
    const value = await resolved(dict?.get(key));
    return isName(value) ? value.name : undefined;
}

export async function listIn(dict: Dict | undefined, key: string): Promise<Value[]> {
    const value = await resolved(dict?.get(key));
    return Array.isArray(value) ? value : [];
}

/** The numbers in a list, such as the corners of a box. There are none when it has something else in it. */
export async function numbersIn(dict: Dict | undefined, key: string): Promise<number[]> {
    const values = await Promise.all((await listIn(dict, key)).map(resolved));
    return values.every(isNumber) ? values : [];
}

/** The dictionary that `value` is, or stands for. That of a stream counts too. */
export async function dictOf(value: Value | undefined): Promise<Dict | undefined> {
    const found = await resolved(value);
    if (isStream(found)) return found.dict;
    return isDict(found) ? found : undefined;
}

function isObject(value: Value): value is Exclude<Value, null | boolean | number> {
    return typeof value === "object" && value !== null;
}
