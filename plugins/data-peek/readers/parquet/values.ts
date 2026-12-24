// Reads the values of a page in the ways in which Parquet writes them.

import { broken } from "../../data/broken.ts";
import { cut, viewOf } from "../../data/bytes.ts";
import type { Cell } from "../../data/values.ts";
import { say } from "../../words.ts";
import { bitsAt } from "./bits.ts";
import { byBeginnings, byLengths, deltasOf } from "./deltas.ts";
import { runsOf, type Taking } from "./runs.ts";
import type { Leaf } from "./schema.ts";
import { BOOLEAN, BYTES, DOUBLE, FIXED_BYTES, FLOAT, INT32, INT64, INT96, type Raw } from "./types.ts";

/** The ways by their numbers in the format. */
const PLAIN = 0;
const OLD_DICTIONARY = 2;
const RUNS = 3;
const DELTAS = 5;
const LENGTHS = 6;
const BEGINNINGS = 7;
const DICTIONARY = 8;
const SPLIT = 9;

/** The values of a page as cells. A page can have only their places in a dictionary, which stands before all pages. */
export function cellsOf(bytes: Uint8Array, way: number, leaf: Leaf, dictionary: ArrayLike<Cell>): Taking<Cell> {
    if (way !== DICTIONARY && way !== OLD_DICTIONARY) return converted(valuesOf(bytes, way, leaf), leaf.kind.cellOf);
    return converted(runsOf(bytes.subarray(1), bytes[0]), (place) => {
        if (place >= dictionary.length) throw broken();
        return dictionary[place];
    });
}

function valuesOf(bytes: Uint8Array, way: number, leaf: Leaf): Taking<Raw> {
    switch (way) {
        case PLAIN:
            return plain(bytes, leaf);
        case RUNS:
            // Only yes and no are written like this. How many bytes they take stands in the first four.
            return converted(runsOf(bytes.subarray(4), 1), (bit) => bit === 1);
        case DELTAS:
            return deltasOf(bytes, 0, leaf.physical === INT32 ? 32 : 64).take;
        case LENGTHS:
            return byLengths(bytes);
        case BEGINNINGS:
            return byBeginnings(bytes);
        case SPLIT:
            return plain(joined(bytes, widthOf(leaf)), leaf);
        default:
            throw new Error(say("Its values are written in a way that can't be read here"));
    }
}

/** How many bytes each value takes. */
function widthOf({ physical, length }: Leaf): number {
    if (physical === FIXED_BYTES && length < 1) throw broken();
    if (physical === FIXED_BYTES) return length;
    if (physical === INT96) return 12;
    return physical === INT64 || physical === DOUBLE ? 8 : 4;
}

/** Values as they are, one behind the other. */
function plain(bytes: Uint8Array, leaf: Leaf): Taking<Raw> {
    const width = widthOf(leaf);
    const view = viewOf(bytes);
    let at = 0;
    const numbers =
        <T>(numberAt: (from: number) => T): Taking<T> =>
        (count) =>
            Array.from({ length: count }, () => {
                at += width;
                return numberAt(at - width);
            });
    switch (leaf.physical) {
        case BOOLEAN:
            return (count) => {
                at += count;
                if (at > bytes.length * 8) throw broken();
                return Array.from({ length: count }, (_, index) => bitsAt(bytes, at - count + index, 1) === 1);
            };
        case INT32:
            return numbers((from) => view.getInt32(from, true));
        case INT64:
            return numbers((from) => view.getBigInt64(from, true));
        case FLOAT:
            return numbers((from) => view.getFloat32(from, true));
        case DOUBLE:
            return numbers((from) => view.getFloat64(from, true));
        case INT96:
        case FIXED_BYTES:
            return parts(() => {
                at += width;
                return cut(bytes, at - width, at);
            });
        case BYTES:
            return parts(() => {
                const from = at + 4;
                at = from + view.getUint32(at, true);
                return cut(bytes, from, at);
            });
        default:
            throw broken();
    }
}

const parts =
    (next: () => Uint8Array): Taking<Uint8Array> =>
    (count) =>
        Array.from({ length: count }, next);

function converted<T, R>(take: Taking<T>, convert: (value: T) => R): Taking<R> {
    return (count) => {
        const values = take(count);
        const results: R[] = Array(count);
        for (let index = 0; index < count; index += 1) results[index] = convert(values[index]);
        return results;
    };
}

/** Values of which the file has first all first bytes, then all second ones, and so on, as they were before that. */
function joined(bytes: Uint8Array, width: number): Uint8Array {
    const count = Math.floor(bytes.length / width);
    const values = new Uint8Array(count * width);
    for (let byte = 0; byte < width; byte += 1) {
        for (let index = 0; index < count; index += 1) values[index * width + byte] = bytes[byte * count + index];
    }
    return values;
}
