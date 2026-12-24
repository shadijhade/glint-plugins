// Reads wide tables some columns after the others, so that not all of them need memory at the same time.

import { isShortage } from "../data/memory.ts";
import type { Table } from "../data/table.ts";

/** How many columns are read at once, if the others can be read later. */
const TOGETHER = 16;

/**
 * Calls `read` with the numbers of the first columns of a table, some after the others if the file has each column by
 * itself. If the memory is too short for so many, `read` is called for fewer of them, beginning with the same one.
 */
export async function inGroups(
    { isByColumns }: Table,
    count: number,
    read: (columns: readonly number[]) => Promise<void>,
): Promise<void> {
    let from = 0;
    let size = isByColumns ? TOGETHER : count;
    do {
        const columns = Array.from({ length: Math.min(size, count - from) }, (_, index) => from + index);
        try {
            await read(columns);
            from += columns.length;
        } catch (error) {
            if (!isShortage(error) || !isByColumns || columns.length === 1) throw error;
            size = Math.ceil(columns.length / 2);
        }
    } while (from < count);
}
