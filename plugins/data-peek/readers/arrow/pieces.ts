// Finds out how many rows of an Arrow file make a piece. The places between texts and between lists tell how long they
// are before they are read.

import { numbersOf } from "./cells.ts";
import type { Vector } from "./vectors.ts";

/** How many bytes a value takes in memory beside those that it has in the file. */
const VALUE = 32;

/** Up to where the values of a column take so many bytes in memory, more or less. At least one is always among them. */
export async function endOfPiece(vector: Vector, from: number, to: number, most: number): Promise<number> {
    if (to - from <= 1) return to;
    const { field, parts, fields } = vector;
    const layout = field.dictionary?.places ?? field.layout;
    const last = Math.min(to, from + Math.max(1, Math.floor(most / VALUE)));
    const count = last - from;
    /** The first values of which the numbers aren't above this one. */
    const within = (numbers: readonly number[], end: number) => {
        const first = numbers.findIndex((number) => number > end);
        return first < 0 ? last : from + Math.max(1, first);
    };
    switch (layout.kind) {
        case "fixed":
            return Math.min(last, from + Math.max(1, Math.floor(most / (VALUE + layout.width))));
        case "bytes": {
            const [start, ...ends] = await numbersOf(parts[1], layout.width, from, count + 1);
            return within(ends, start + most);
        }
        case "views":
        case "listViews": {
            const isList = layout.kind === "listViews";
            const lengths = await (isList
                ? numbersOf(parts[2], layout.width, from, count)
                : numbersOf(parts[1], 4, from * 4, count * 4));
            let sum = 0;
            const sums = Array.from({ length: count }, (_, index) => (sum += lengths[isList ? index : index * 4]));
            return within(sums, isList ? most / VALUE : most);
        }
        case "list":
        case "map": {
            const [start, ...ends] = await numbersOf(parts[1], layout.width, from, count + 1);
            return within(ends, await endOfPiece(fields[0], start, ends[count - 1], most));
        }
        case "fixedList": {
            const { length } = layout;
            if (length === 0) return last;
            const end = await endOfPiece(fields[0], from * length, last * length, most);
            return Math.min(last, Math.max(from + 1, Math.floor(end / length)));
        }
        case "struct": {
            let end = last;
            for (const inside of fields) end = await endOfPiece(inside, from, end, most / fields.length);
            return end;
        }
        default:
            return last;
    }
}
