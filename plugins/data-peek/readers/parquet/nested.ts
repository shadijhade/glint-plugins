// Puts nested values together as JSON. The file has them in pieces, one column for each innermost part.

import { broken, tooLarge } from "../../data/broken.ts";
import { asKey, jsonOf } from "../../data/json.ts";
import { type Cell, weightOf } from "../../data/values.ts";
import { type Portion, timesIn } from "./pages.ts";
import type { Leaf, Shape } from "./schema.ts";
import type { Taker } from "./takers.ts";

/** How many bytes the values of a single row can take. That is enough for two million numbers. */
const LARGEST = 48 << 20;

/** The values of an innermost column, one after the other. */
type Stream = Pick<Taker, "load"> & {
    /** The levels of the next value. Behind the last one, they are 0. */
    readonly definition: () => number;
    readonly repetition: () => number;
    readonly take: () => Cell;
};

/** Takes a nested column from the portions of its innermost ones. */
export function nestedTaker(shape: Shape, portions: readonly AsyncIterator<Portion>[], most: number): Taker {
    const streams = shape.leaves.map((leaf, index) => streamOf(portions[index], leaf, most / portions.length));
    const read = readerOf(shape, streams);
    return {
        async load(rows) {
            let whole = rows;
            for (const { load } of streams) whole = Math.min(whole, await load(whole));
            return whole;
        },
        take: (rows) =>
            Array.from({ length: rows }, () => {
                const json = read();
                return json === "null" ? null : { json };
            }),
    };
}

function streamOf(portions: AsyncIterator<Portion>, leaf: Leaf, most: number): Stream {
    const loaded: Portion[] = [];
    /** Where the next value is in the first of them. */
    let at = 0;
    /** How many of the values that are there begin a row. */
    let begun = 0;
    const repetition = () => loaded[0]?.repetitions?.[at] ?? 0;
    return {
        async load(rows) {
            // The last of the rows is whole when another one begins behind it.
            for (let weight = 0; begun < 2 || (begun <= rows && weight < most);) {
                const { value, done } = await portions.next();
                if (done && begun === 0) throw broken();
                if (done) return Math.min(rows, begun);
                loaded.push(value);
                begun += value.repetitions ? timesIn(value.repetitions, 0) : value.cells.length;
                weight += weightOf(value.cells);
                if (weight > LARGEST) throw tooLarge();
            }
            return Math.min(rows, begun - 1);
        },
        definition: () => (loaded[0] ? (loaded[0].definitions?.[at] ?? leaf.definition) : 0),
        repetition,
        take() {
            const [first] = loaded;
            if (!first) return null;
            if (repetition() === 0) begun -= 1;
            const cell = first.cells[at];
            at += 1;
            if (at === first.cells.length) {
                loaded.shift();
                at = 0;
            }
            return cell;
        },
    };
}

/** What reads the next value of a shape as JSON, from the streams of its innermost columns. */
function readerOf(shape: Shape, streams: readonly Stream[]): () => string {
    const [first] = streams;
    const read = contentReader(shape, streams);
    return () => {
        if (first.definition() >= shape.definition) return read();
        return withoutContent(streams, "null");
    };
}

/** Where nothing is, each innermost column has a value that says so. */
function withoutContent(streams: readonly Stream[], json: string): string {
    for (const { take } of streams) take();
    return json;
}

function contentReader({ list, parts }: Shape, streams: readonly Stream[]): () => string {
    const [first] = streams;
    if (list) {
        const { item, isMap, filled, repetition } = list;
        const readItem = isMap ? pairReader(item, streams) : readerOf(item, streams);
        return () => {
            if (first.definition() < filled) return withoutContent(streams, isMap ? "{}" : "[]");
            const items: string[] = [];
            do items.push(readItem());
            while (first.repetition() === repetition);
            return isMap ? `{${items.join(",")}}` : `[${items.join(",")}]`;
        };
    }
    if (!parts) return () => jsonOf(first.take());
    const readers = partReaders(parts, streams);
    const names = parts.map(({ name }) => JSON.stringify(name));
    return () => `{${readers.map((read, index) => `${names[index]}:${read()}`).join(",")}}`;
}

/** What reads a key of a map and its value. */
function pairReader({ parts = [] }: Shape, streams: readonly Stream[]): () => string {
    const [key, value] = partReaders(parts, streams);
    return () => `${asKey(key())}:${value()}`;
}

function partReaders(parts: readonly Shape[], streams: readonly Stream[]): (() => string)[] {
    let at = 0;
    return parts.map((part) => {
        at += part.leaves.length;
        return readerOf(part, streams.slice(at - part.leaves.length, at));
    });
}
