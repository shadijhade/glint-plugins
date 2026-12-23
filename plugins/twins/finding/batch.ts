// Reads many files, a few at once.

import { Refused, type Item } from "glint";

/** How many files are read at once. */
const AT_ONCE = 6;

/** Files and folders that weren't read: something is wrong with them, or they are only online. */
export type Unread = Set<Item>;

/** Calls `read` for each of the `files`, but not for those that are only online: that would download them. */
export async function readEach(
    files: readonly Item[],
    unread: Unread,
    read: (file: Item) => Promise<unknown>,
): Promise<void> {
    let next = 0;
    const worker = async () => {
        while (next < files.length) {
            const file = files[next];
            next += 1;
            if (file.isOnline || !(await goesWell(read(file)))) unread.add(file);
        }
    };
    try {
        await Promise.all(Array.from({ length: AT_ONCE }, worker));
    } finally {
        // Once one of them has ended with an error, no other begins.
        next = files.length;
    }
}

/**
 * Puts files into groups by what `read` gives for each of them, but for those that can't be read. They stay in their
 * order, whichever was read first.
 */
export async function groupsBy(
    files: readonly Item[],
    unread: Unread,
    read: (file: Item) => Promise<string>,
): Promise<Item[][]> {
    const keys = new Map<Item, string>();
    await readEach(files, unread, async (file) => keys.set(file, await read(file)));
    const known = files.filter((file) => keys.has(file));
    return [...Map.groupBy(known, (file) => keys.get(file)).values()];
}

/** Whether a file can be read. Being stopped and faults in the code go on their way. */
async function goesWell(reading: Promise<unknown>): Promise<boolean> {
    try {
        await reading;
        return true;
    } catch (error) {
        if (error instanceof Refused || (error instanceof Error && error.name === "Error")) return false;
        throw error;
    }
}
