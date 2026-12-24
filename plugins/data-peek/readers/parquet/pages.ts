// Reads one innermost column of a Parquet file, page by page.

import type { Reading } from "../../data/blocks.ts";
import { cut, viewOf } from "../../data/bytes.ts";
import type { Memory } from "../../data/memory.ts";
import { type Cell, weightOf } from "../../data/values.ts";
import { unpackPage } from "../../unpack/codecs.ts";
import { say } from "../../words.ts";
import { runsOf, type Taking, widthOf } from "./runs.ts";
import type { Leaf } from "./schema.ts";
import { numberIn, readStruct, type Struct, structIn } from "./thrift.ts";
import { cellsOf } from "./values.ts";

/** Where the values of an innermost column stand for some of the rows. */
export type Chunk = { readonly leaf: Leaf; readonly start: number; readonly count: number; readonly codec: number };

/** Some values of a column, with their levels if it has any. One that isn't there is null. */
export type Portion = {
    readonly cells: readonly Cell[];
    readonly definitions: ArrayLike<number> | undefined;
    readonly repetitions: ArrayLike<number> | undefined;
};

/** The kinds of pages, by their numbers in the format. */
const VALUES = 0;
const DICTIONARY = 2;
const NEW_VALUES = 3;

/** How many bytes are read to find the head of a page, and how many at most if they are too few. */
const HEAD = 1 << 15;
const LONGEST_HEAD = 1 << 23;

/** How many values are worked out at once. A single page can have millions of them. */
const PORTION = 2048;

type Page = {
    readonly kind: number;
    readonly count: number;
    readonly way: number;
    readonly definitions: Taking<number> | undefined;
    readonly repetitions: Taking<number> | undefined;
    /** The bytes of the values that are there. */
    readonly values: Uint8Array;
};

/** Reads a column. `ofWords` and `ofPage` count what its dictionary and the page that is read take in memory. */
export async function* portionsOf(
    read: Reading,
    size: number,
    { leaf, start, count, codec }: Chunk,
    [ofWords, ofPage]: readonly [Memory, Memory],
): AsyncGenerator<Portion> {
    let words: Cell[] = [];
    let at = start;
    /** Reads the page that comes next. Nothing is left of the one before it, nor of the packed bytes. */
    const next = async (): Promise<Page> => {
        ofPage.clear();
        const { struct, end } = await headAt(read, at, size, ofPage);
        const length = numberIn(struct, 3) ?? 0;
        const bytes = await read(at + end, length, ofPage);
        at += end + length;
        ofPage.grow(Math.max(length, numberIn(struct, 2) ?? 0));
        return openPage(struct, bytes, leaf, async (packed, unpacked) => {
            if (codec === 0) return packed;
            const page = await unpackPage(packed, codec, unpacked);
            ofPage.hold(page);
            return page;
        });
    };
    for (let left = count; left > 0;) {
        const page = await next();
        if (page.kind === DICTIONARY) {
            words = Array.from(cellsOf(page.values, 0, leaf, [])(page.count));
            ofWords.clear();
            ofWords.grow(weightOf(words));
            continue;
        }
        left -= page.count;
        yield* inPortions(page, leaf, words);
    }
}

/** Reads the head of a page. The least and the greatest value can stand in it, and some programs don't cut long texts. */
async function headAt(read: Reading, at: number, size: number, memory: Memory): Promise<ReturnType<typeof readStruct>> {
    for (let length = HEAD; ; length *= 16) {
        const bytes = await read(at, Math.min(length, size - at), memory);
        try {
            return readStruct(bytes);
        } catch (error) {
            if (bytes.length < length || length === LONGEST_HEAD) throw error;
        }
    }
}

type Unpacking = (packed: Uint8Array, unpacked: number) => Promise<Uint8Array>;

async function openPage(head: Struct, bytes: Uint8Array, leaf: Leaf, unpack: Unpacking): Promise<Page> {
    const [kind, size] = [numberIn(head, 1) ?? 0, numberIn(head, 2) ?? 0];
    switch (kind) {
        case VALUES:
            return openValues(structIn(head, 5) ?? head, await unpack(bytes, size), leaf);
        case NEW_VALUES:
            return openNewValues(structIn(head, 8) ?? head, bytes, size, leaf, unpack);
        case DICTIONARY: {
            const count = numberIn(structIn(head, 7) ?? head, 1) ?? 0;
            return { ...EMPTY, kind, count, values: await unpack(bytes, size) };
        }
        default:
            // Pages of other kinds only help to find something.
            return EMPTY;
    }
}

const EMPTY: Page = {
    kind: VALUES,
    count: 0,
    way: 0,
    definitions: undefined,
    repetitions: undefined,
    values: new Uint8Array(0),
};

/** A page in which all is packed together. The levels have their length before them. */
function openValues(head: Struct, bytes: Uint8Array, leaf: Leaf): Page {
    const view = viewOf(bytes);
    let at = 0;
    const levels = (most: number, way: number | undefined) => {
        if (most === 0) return undefined;
        if (way !== 3) throw new Error(say("Its values are written in a way that can't be read here"));
        const from = at + 4;
        at = from + view.getUint32(at, true);
        return runsOf(cut(bytes, from, at), widthOf(most));
    };
    const repetitions = levels(leaf.repetition, numberIn(head, 4));
    const definitions = levels(leaf.definition, numberIn(head, 3));
    const [count, way] = [numberIn(head, 1) ?? 0, numberIn(head, 2) ?? 0];
    return { kind: VALUES, count, way, definitions, repetitions, values: bytes.subarray(at) };
}

/** A page of the second version, in which the levels are never packed, and their lengths stand in the head. */
async function openNewValues(
    head: Struct,
    bytes: Uint8Array,
    size: number,
    leaf: Leaf,
    unpack: Unpacking,
): Promise<Page> {
    const middle = numberIn(head, 6) ?? 0;
    const end = middle + (numberIn(head, 5) ?? 0);
    // The packed bytes are gone once the values are unpacked, and the levels are still read then.
    const levels = (most: number, from: number, to: number) =>
        most === 0 ? undefined : runsOf(cut(bytes, from, to).slice(), widthOf(most));
    const rest = cut(bytes, end, bytes.length);
    const isPacked = head.get(7) !== false && rest.length > 0;
    return {
        kind: NEW_VALUES,
        count: numberIn(head, 1) ?? 0,
        way: numberIn(head, 4) ?? 0,
        repetitions: levels(leaf.repetition, 0, middle),
        definitions: levels(leaf.definition, middle, end),
        values: isPacked ? await unpack(rest, size - end) : rest,
    };
}

function* inPortions(page: Page, leaf: Leaf, dictionary: ArrayLike<Cell>): Generator<Portion> {
    let take: Taking<Cell> | undefined;
    for (let left = page.count; left > 0; left -= PORTION) {
        const count = Math.min(left, PORTION);
        const repetitions = page.repetitions?.(count);
        const definitions = page.definitions?.(count);
        const filled = definitions ? timesIn(definitions, leaf.definition) : count;
        // Where nothing is there, the page can have no bytes for the values at all.
        if (filled > 0) take ??= cellsOf(page.values, page.way, leaf, dictionary);
        const values = take?.(filled) ?? [];
        const cells = definitions ? withGaps(values, definitions, leaf.definition) : Array.from(values);
        yield { cells, definitions, repetitions };
    }
}

/** How many of the levels are this one. */
export function timesIn(levels: ArrayLike<number>, level: number): number {
    let times = 0;
    for (let index = 0; index < levels.length; index += 1) if (levels[index] === level) times += 1;
    return times;
}

/** The values, with null for each that isn't there. */
function withGaps(values: ArrayLike<Cell>, definitions: ArrayLike<number>, level: number): Cell[] {
    const cells: Cell[] = Array(definitions.length).fill(null);
    let at = 0;
    for (let index = 0; index < cells.length; index += 1) {
        if (definitions[index] !== level) continue;
        cells[index] = values[at];
        at += 1;
    }
    return cells;
}
