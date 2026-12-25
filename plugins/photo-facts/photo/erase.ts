// Takes entries out of directories while everything else stays where it is.

import { integerAt, integerBytes, joined } from "./bytes.ts";
import { HEAD, type Directory, type Entry } from "./directories.ts";
import { blank, type Edit } from "./edit.ts";

/** Zeros in place of a directory and of all that it says. Nothing may lead there any more. */
export function erased(directory: Directory | undefined): Edit[] {
    if (!directory) return [];
    const { block, at, length, entries } = directory;
    return [blank(block.source.start + at, length), ...values(directory, entries.values())];
}

/** Takes the entries out of a directory for which `isOut` is true, and zeros what they said. The others move up. */
export async function without(directory: Directory, isOut: (tag: number) => boolean): Promise<Edit[]> {
    const { block, at, length, entries, next } = directory;
    const { source, isLittle } = block;
    const out = Array.from(entries).flatMap(([tag, entry]) => (isOut(tag) ? [entry] : []));
    if (!out.length) return [];
    const table = await source.read(at, length);
    const rows = Array.from({ length: Math.floor((length - 2) / 12) }, (_, row) =>
        table.subarray(2 + row * 12, 14 + row * 12),
    );
    const left = rows.filter((row) => !isOut(integerAt(row, 0, 2, isLittle)));
    // Behind the last entry stands where the next directory is. Now there is room for that before the end of this one.
    // What is behind it stays, as that can be a value.
    const data = new Uint8Array(length);
    data.set(joined([integerBytes(left.length, 2, isLittle), ...left, integerBytes(next, 4, isLittle)]));
    return [{ at: source.start + at, length, data }, ...values(directory, out)];
}

/**
 * Zeros in place of values. Those of up to four bytes stand in the directory itself. A longer one that is said to be
 * there, or where all of it begins, isn't one: with zeros in these places, everything else would be lost, too.
 */
const values = ({ block: { source }, at: start, length: size }: Directory, entries: Iterable<Entry>): Edit[] =>
    Array.from(entries).flatMap(({ at, length }) => {
        const isApart = at >= HEAD && (at + length <= start || at >= start + size);
        return isApart ? [blank(source.start + at, length)] : [];
    });
