// Finds what is in a document more than once, such as a picture that each page has for itself.

import { gathered, latin } from "./bytes.ts";
import type { Draft } from "./draft.ts";
import { isStream, RefMap, type Ref, type Stream, type Value } from "./values.ts";
import { objectsFrom } from "./walk.ts";
import { serialized } from "./write.ts";

/** Has only one written of several streams or lists that are the same. */
export async function mergeSame(draft: Draft): Promise<void> {
    const hashes = new RefMap<string>();
    // Two pictures only say the same once what they lead to is one, such as what their colors mean.
    while (await mergesSome(draft, hashes));
}

async function mergesSome(draft: Draft, hashes: RefMap<string>): Promise<boolean> {
    const candidates: [ref: Ref, value: Value][] = [];
    const sizes = new Map<number, number>();
    for await (const [ref, value] of objectsFrom(draft, draft.trailer)) {
        // Of other objects there can be two that are meant to be two, such as fields and layers. So can empty lists,
        // which somebody may add to later, as with notes to a page.
        if (!isStream(value) && !(Array.isArray(value) && value.length)) continue;
        candidates.push([ref, value]);
        if (!isStream(value)) continue;
        const size = await value.size();
        sizes.set(size, (sizes.get(size) ?? 0) + 1);
    }
    const numberOf = numbersIn(draft);
    const kept = new Map<string, Ref>();
    let isMerged = false;
    for (const [ref, value] of candidates) {
        let text = isStream(value) ? "" : serialized(value, numberOf);
        if (isStream(value)) {
            // The bytes of a stream are only looked at when there is another one with so many.
            if (sizes.get(await value.size()) === 1) continue;
            const dict = new Map([...value.dict, ["Length", null]]);
            text = `${serialized(dict, numberOf)} ${await hashOf(ref, value, hashes)}`;
        }
        const same = kept.get(text);
        if (same) draft.set(ref, same);
        else kept.set(text, ref);
        isMerged ||= same !== undefined;
    }
    return isMerged;
}

/** Gives each object a number, so that the values that lead to it can be compared as texts. */
function numbersIn(draft: Draft): (ref: Ref) => number | undefined {
    const numbers = new RefMap<number>();
    let last = 0;
    return (ref) => {
        const place = draft.placeOf(ref);
        if (!place) return undefined;
        const number = numbers.get(place) ?? (last += 1);
        numbers.set(place, number);
        return number;
    };
}

async function hashOf(ref: Ref, stream: Stream, hashes: RefMap<string>): Promise<string> {
    const known = hashes.get(ref);
    if (known !== undefined) return known;
    const hash = latin(new Uint8Array(await crypto.subtle.digest("SHA-256", await gathered(stream.parts()))));
    hashes.set(ref, hash);
    return hash;
}
