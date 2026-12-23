// What is to be changed in a file, and the file with these changes.

import type { Item } from "glint";
import { say } from "../words.ts";
import { joined, type Bytes } from "./bytes.ts";

/** Something else in place of a piece of a file. */
export interface Edit {
    /** Where the piece begins, and how many bytes it has. */
    readonly at: number;
    readonly length: number;
    readonly data: Bytes;
}

/** How much is read at once. */
const PART = 1 << 20;

/** What is said of a file whose parts aren't where they should be. A change could hit the picture in it. */
export const damaged = (): Error => new Error(say("It is damaged. Save it anew with another program first"));

export const cut = (at: number, length: number): Edit => ({ at, length, data: new Uint8Array() });

/** Zeros in place of a piece, or another byte again and again. Everything behind it stays where it is. */
export const blank = (at: number, length: number, byte = 0): Edit => ({
    at,
    length,
    data: new Uint8Array(length).fill(byte),
});

/**
 * The `edits` one after another, with those as one that touch each other. One that begins within another goes: that already
 * says what is to be there.
 */
export function inOrder(edits: readonly Edit[]): Edit[] {
    // Where something new comes in before a piece, that is first. Of two pieces, the longer one is.
    const rank = ({ length }: Edit) => (length ? -length : -Infinity);
    const all: Edit[] = [];
    for (const edit of edits.toSorted((one, other) => one.at - other.at || (rank(one) < rank(other) ? -1 : 1))) {
        const last = all.at(-1);
        const end = last ? last.at + last.length : -1;
        if (edit.at > end) all.push(edit);
        if (!last || edit.at !== end) continue;
        const { at, length, data } = last;
        all[all.length - 1] = { at, length: length + edit.length, data: joined([data, edit.data]) };
    }
    return all;
}

/** The bytes of `item` with these changes. All others go through as they are. */
export async function* edited(item: Item, edits: readonly Edit[]): AsyncGenerator<Bytes> {
    let at = 0;
    for (const edit of [...inOrder(edits), cut(item.size, 0)]) {
        while (at < edit.at) {
            const part = await item.bytes(at, Math.min(PART, edit.at - at));
            // It has become shorter meanwhile, and whoever writes the file finds that out.
            if (!part.length) return;
            yield part;
            at += part.length;
        }
        yield edit.data;
        at += edit.length;
    }
}
