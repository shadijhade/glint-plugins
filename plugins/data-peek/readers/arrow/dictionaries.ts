// The dictionaries of an Arrow file. They have values that stand in the columns only by their numbers.

import { broken, tooLarge } from "../../data/broken.ts";
import { counting, type Keeping, type Memory } from "../../data/memory.ts";
import { type Cell, weightOf } from "../../data/values.ts";
import { cellsOf, type Dictionaries } from "./cells.ts";
import { type Flat, numberIn, tableIn } from "./flat.ts";
import type { Field } from "./schema.ts";
import type { Vector } from "./vectors.ts";

/** How many values can come at once. All of them stay in memory. */
const MOST = 1 << 22;

/** The values so far, and those that nobody has read yet, with what counts their parts. */
type Dictionary = {
    readonly values: Cell[];
    readonly unread: { readonly vector: Vector; readonly parts: Keeping }[];
    readonly memory: Memory;
};

/** Keeps the dictionaries as they come. `vectors` finds the values of a field in a batch. */
export function dictionariesOf(
    fields: readonly Field[],
    vectors: (fields: readonly Field[], batch: Flat, body: number, parts: Keeping) => Vector[],
) {
    const all = new Map<number, Dictionary>();
    const keeping = counting();

    /** Reads the values once somebody needs them. */
    const read: Dictionaries = async (id) => {
        const dictionary = all.get(id);
        // Where all values are null, the file doesn't need to have one.
        if (!dictionary) return [];
        const { values, unread, memory } = dictionary;
        for (let next = unread.shift(); next; next = unread.shift()) {
            const { vector, parts } = next;
            try {
                const cells = await cellsOf(vector, 0, vector.length, read);
                memory.grow(weightOf(cells));
                for (const cell of cells) values.push(cell);
            } finally {
                parts.clear();
            }
        }
        return values;
    };

    return {
        read,
        /** Takes the message of a dictionary. It can have all values, or more of them. */
        add(content: Flat, body: number): void {
            const id = numberIn(content, 0, 8);
            const batch = tableIn(content, 1);
            const field = valuesOf(fields, id);
            if (!batch || !field) throw broken();
            const parts = counting();
            const [vector] = vectors([field], batch, body, parts);
            if (vector.length > MOST) throw tooLarge();
            const known = all.get(id);
            const isMore = numberIn(content, 2, 1) !== 0;
            if (known && isMore) {
                known.unread.push({ vector, parts });
                return;
            }
            known?.memory.clear();
            all.set(id, { values: [], unread: [{ vector, parts }], memory: keeping.part() });
        },
        clear: keeping.clear,
    };
}

/** The field for the values of a dictionary, wherever it is used. */
function valuesOf(fields: readonly Field[], id: number): Field | undefined {
    for (const field of fields) {
        if (field.dictionary?.id === id) return { ...field, dictionary: undefined };
        const inside = valuesOf(field.fields, id);
        if (inside) return inside;
    }
}
