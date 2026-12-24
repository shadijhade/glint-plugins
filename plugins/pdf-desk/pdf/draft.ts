// A document that is to be written: what is new in it, and what it has from files, as it is there or changed.

import type { Bytes } from "./bytes.ts";
import { dictOf, isRef, isStream, RefMap, type Dict, type Home, type Ref, type Value } from "./values.ts";

const sixteenBytes = (): Bytes => crypto.getRandomValues(new Uint8Array(16));

export class Draft implements Home {
    /** What stands above everything else. All that it leads to is written, from whatever file, and nothing else. */
    readonly trailer: Dict = new Map();
    /** What the document is known by, also after it was changed, and what only this version of it is. */
    id: Bytes = sixteenBytes();
    readonly version = sixteenBytes();
    /** The new objects, and what others are here instead of what they are in their files. */
    readonly #values = new RefMap<Value>();
    #last = 0;

    /** Adds an object. It can be `set` later, when what belongs in it isn't known yet. */
    add(value: Value = null): Ref {
        const ref = { home: this, number: (this.#last += 1) };
        this.set(ref, value);
        return ref;
    }

    /** Has `value` for what `ref` stands for. `null` leaves it out, and of a reference it is the object that is written. */
    set(ref: Ref, value: Value): void {
        this.#values.set(ref, value);
    }

    /** Changes some keys of the dictionary that `ref` stands for, also when a stream is behind it. */
    async edit(ref: Ref, changes: Dict): Promise<void> {
        const value = await this.valueOf(ref);
        const dict = new Map([...((await dictOf(value)) ?? []), ...changes]);
        this.set(ref, isStream(value) ? { ...value, dict } : dict);
    }

    async object(number: number): Promise<Value> {
        return this.#values.get({ home: this, number }) ?? null;
    }

    /** What is to be written for `ref`. */
    async valueOf(ref: Ref): Promise<Value> {
        const own = this.#values.get(ref);
        return own === undefined ? ref.home.object(ref.number) : own;
    }

    /** The reference whose object is written for `ref`. There is none when it is left out. */
    placeOf(ref: Ref): Ref | undefined {
        const own = this.#values.get(ref);
        if (own === null) return undefined;
        return own !== undefined && isRef(own) ? this.placeOf(own) : ref;
    }
}
