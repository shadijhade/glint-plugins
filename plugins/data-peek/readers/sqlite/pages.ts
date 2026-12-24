// The pages that a SQLite database is made of, and what the beginning of the file says of them.

import type { Item } from "glint";
import { broken } from "../../data/broken.ts";

/** How many bytes are read at once, and how many that nobody needs may lie between two pages for that. */
const PORTION = 1 << 21;
const GAP = 1 << 15;

export type Database = {
    /**
     * How many bytes of each page have something in them. What is behind them is for extensions, such as encryption.
     */
    readonly usable: number;
    /** How many pages there are, and how many are read at once. */
    readonly count: number;
    readonly portion: number;
    /** Whether new changes go into another file first, which lies beside this one. */
    readonly hasLog: boolean;
    readonly textOf: (bytes: Uint8Array) => string;
    /** Reads pages by their numbers. The first one is 1. */
    readonly read: (numbers: readonly number[]) => Promise<DataView[]>;
};

export async function openDatabase(item: Item): Promise<Database> {
    const head = await item.bytes(0, 100);
    if (head.length < 100) throw broken();
    const view = new DataView(head.buffer, head.byteOffset);
    // Two bytes can't say 65536, so 1 stands for it.
    const size = view.getUint16(16) === 1 ? 65536 : view.getUint16(16);
    const usable = size - head[20];
    if (size < 512 || !Number.isInteger(Math.log2(size)) || usable < 480) throw broken();
    const encoding = ["utf-8", "utf-8", "utf-16le", "utf-16be"][view.getUint32(56)];
    if (!encoding) throw broken();
    const decoder = new TextDecoder(encoding, { ignoreBOM: true });
    const count = Math.floor(item.size / size);
    return {
        usable,
        count,
        portion: PORTION / size,
        hasLog: head[18] === 2,
        textOf: (bytes) => decoder.decode(bytes),
        read: (numbers) => readPages(item, numbers, size, count),
    };
}

async function readPages(item: Item, numbers: readonly number[], size: number, count: number): Promise<DataView[]> {
    // In a broken file, what should be the number of a page can be anything, and even no number.
    if (!numbers.every((number) => Number.isInteger(number) && number >= 1 && number <= count)) throw broken();
    const pages: DataView[] = Array(numbers.length);
    await Promise.all(
        runsOf(numbers, size).map(async (run) => {
            const [{ number: first }] = run;
            const length = (run[run.length - 1].number - first + 1) * size;
            const { buffer, byteOffset } = await item.bytes((first - 1) * size, length);
            for (const { number, index } of run) {
                pages[index] = new DataView(buffer, byteOffset + (number - first) * size, size);
            }
        }),
    );
    return pages;
}

/** The number of a page, and its place among those that are wanted. */
type Wanted = { readonly number: number; readonly index: number };

/** Pages that lie so near to one another that they are read at once. */
function runsOf(numbers: readonly number[], size: number): Wanted[][] {
    const runs: Wanted[][] = [];
    const wanted = numbers.map((number, index) => ({ number, index })).sort((a, b) => a.number - b.number);
    for (const one of wanted) {
        const run = runs.at(-1);
        const isNear = (to: Wanted | undefined, bytes: number) => to && (one.number - to.number) * size < bytes;
        if (run && isNear(run.at(-1), GAP) && isNear(run[0], PORTION)) run.push(one);
        else runs.push([one]);
    }
    return runs;
}
