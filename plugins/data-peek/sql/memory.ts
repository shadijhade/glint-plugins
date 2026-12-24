// About how much memory the lists and sets of a question take.

import type { Memory } from "../data/memory.ts";
import { type Key, weightOfCell } from "../data/values.ts";

/** About how many bytes a list or a set takes that has few values in it, and the place of a key in a long one. */
export const LIST = 200;
const PLACE = 40;

/** Adds a key to a set, counts what it takes, and says whether it is new. */
export function addKey(keys: Set<Key>, key: Key, memory: Memory): boolean {
    const { size } = keys;
    keys.add(key);
    if (keys.size === size) return false;
    memory.grow(PLACE + weightOfCell(key));
    return true;
}
