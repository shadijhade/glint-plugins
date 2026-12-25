// What is to be changed in a file, and the file with these changes.

import type { Item } from "glint";
import { say } from "../words.ts";
import { joined, type Bytes } from "./bytes.ts";

/** A piece of a file. */
export interface Span {
    /** Where it begins, and how many bytes it has. */
    readonly at: number;
    readonly length: number;
}

/** Something else in place of a piece of a file. */
export interface Edit extends Span {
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
 * The `edits` one after another, with those as one that touch each other. Where one begins within another, that already
 * says what is to be there, and only the rest of it counts.
 */
export function inOrder(edits: readonly Edit[]): Edit[] {
    // Where something new comes in before a piece, that is first. Of two pieces, the longer one is.
    const rank = ({ length }: Edit) => (length ? -length : -Infinity);
    const all: Edit[] = [];
    for (const edit of edits.toSorted((one, other) => one.at - other.at || (rank(one) < rank(other) ? -1 : 1))) {
        const last = all.at(-1);
        const end = last ? last.at + last.length : -1;
        if (!last || edit.at > end) all.push(edit);
        else if (edit.at === end || edit.at + edit.length > end) {
            const data = joined([last.data, edit.data.subarray(end - edit.at)]);
            all[all.length - 1] = { at: last.at, length: edit.at + edit.length - last.at, data };
        }
    }
    return all;
}

/** Finds out whether an edit hits one of the pieces that a picture needs. A large picture has very many of them. */
export function hits(needed: readonly Span[]): (edit: Edit) => boolean {
    const all = needed.toSorted((one, other) => one.at - other.at);
    // One can be within another, so for each it is kept how far those up to it go.
    let furthest = 0;
    const ends = all.map(({ at, length }) => (furthest = Math.max(furthest, at + length)));
    return ({ at, length }) => {
        // How many of them begin before the end of the edit.
        let [count, most] = [0, all.length];
        while (count < most) {
            const middle = (count + most) >> 1;
            if (all[middle].at < at + length) count = middle + 1;
            else most = middle;
        }
        return count > 0 && ends[count - 1] > at;
    };
}

/** The `edits`, if none of them hits what a picture needs. In a damaged file, two things can stand in one place. */
export function beside(edits: readonly Edit[], needed: readonly Span[]): Edit[] {
    if (edits.some(hits(needed))) throw damaged();
    return [...edits];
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
