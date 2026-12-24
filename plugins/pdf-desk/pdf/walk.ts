// Goes through all that a document leads to.

import type { Draft } from "./draft.ts";
import { isDict, isRef, isStream, RefMap, type Ref, type Value } from "./values.ts";

/** The objects that `from` leads to, each of them once, and never before one that leads to it. */
export async function* objectsFrom(draft: Draft, from: Value): AsyncGenerator<[ref: Ref, value: Value]> {
    const seen = new RefMap<true>();
    const refs: Ref[] = [];
    function look(value: Value) {
        if (isRef(value)) {
            const place = draft.placeOf(value);
            if (!place || seen.get(place)) return;
            seen.set(place, true);
            refs.push(place);
        } else if (isStream(value)) look(value.dict);
        else if (isDict(value)) for (const item of value.values()) look(item);
        else if (Array.isArray(value)) for (const item of value) look(item);
    }
    look(from);
    // There get to be more of them on the way.
    for (const ref of refs) {
        const value = await draft.valueOf(ref);
        yield [ref, value];
        look(value);
    }
}
