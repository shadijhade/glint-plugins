// Small numbers in runs, as Parquet writes levels and places in a dictionary. A run has either one number that comes
// again and again, or numbers with only the bits that they need.

import { broken } from "../../data/broken.ts";
import { bitsAt, groupsAt } from "./bits.ts";

/** Gives the next so many values. */
export type Taking<T> = (count: number) => ArrayLike<T>;

/** How many bits a number takes that is as great as this one. */
export const widthOf = (most: number): number => 32 - Math.clz32(most);

export function runsOf(bytes: Uint8Array, width: number): Taking<number> {
    if (width > 32) throw broken();
    let at = 0;
    let left = 0;
    let repeated: number | null = null;
    /** Where the next number begins in a run of different ones, in bits. */
    let from = 0;

    function begin(): void {
        const { number, end } = groupsAt(bytes, at);
        const count = Number(number >> 1n);
        if (number & 1n) {
            // Different numbers come in groups of eight.
            repeated = null;
            left = count * 8;
            from = end * 8;
            at = end + count * width;
        } else {
            repeated = bitsAt(bytes, end * 8, width);
            left = count;
            at = end + Math.ceil(width / 8);
            if (at > bytes.length) throw broken();
        }
    }

    return (count) => {
        const numbers = new Uint32Array(count);
        // Where all are the same, they take no bits and can be left out.
        if (width === 0) return numbers;
        for (let done = 0; done < count;) {
            while (left === 0) begin();
            const end = Math.min(count, done + left);
            left -= end - done;
            if (repeated !== null) numbers.fill(repeated, done, end);
            else {
                // Some programs leave out what only fills up the last group of eight, and nobody asks for that.
                if (from + (end - done) * width > bytes.length * 8) throw broken();
                for (let index = done; index < end; index += 1, from += width) {
                    numbers[index] = bitsAt(bytes, from, width);
                }
            }
            done = end;
        }
        return numbers;
    };
}
