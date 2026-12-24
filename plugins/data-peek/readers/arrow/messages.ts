// The messages that an Arrow file is made of: what the columns are, the values of dictionaries, and the rows.

import type { Item } from "glint";
import { broken } from "../../data/broken.ts";
import { viewOf } from "../../data/bytes.ts";
import { type Flat, numberIn, rootOf, tableIn } from "./flat.ts";

/** The kinds of messages, by their numbers in the format. */
export const SCHEMA = 1;
export const DICTIONARY = 2;
export const ROWS = 3;

export type Message = {
    readonly kind: number;
    readonly content: Flat;
    /** Where the bytes of the values begin, and where the next message does. */
    readonly body: number;
    readonly end: number;
};

/** How many bytes are read at first. They are enough for some hundred columns. */
const HEAD = 1 << 14;

/** The message at a place in the file, or nothing at the end of all of them. */
export async function messageAt(item: Item, at: number): Promise<Message | undefined> {
    if (at < 0) throw broken();
    let bytes = await item.bytes(at, HEAD);
    if (bytes.length < 8) return undefined;
    // Before the length stands a mark. Files from before 2019 have none.
    const start = viewOf(bytes).getUint32(0, true) === 0xffffffff ? 8 : 4;
    const length = viewOf(bytes).getInt32(start - 4, true);
    if (length === 0) return undefined;
    if (length < 0 || at + start + length > item.size) throw broken();
    if (start + length > bytes.length) bytes = await item.bytes(at, start + length);
    const message = rootOf(bytes.subarray(start, start + length));
    const content = tableIn(message, 2);
    if (!content) throw broken();
    const body = at + start + length;
    const end = body + numberIn(message, 3, 8);
    if (end < body || end > item.size) throw broken();
    return { kind: numberIn(message, 1, 1), content, body, end };
}
