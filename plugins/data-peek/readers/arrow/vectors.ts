// What some of the rows of an Arrow file have of each field. The values stand in parts, and which parts there are
// depends on the layout.

import type { Reading } from "../../data/blocks.ts";
import { broken } from "../../data/broken.ts";
import type { Keeping } from "../../data/memory.ts";
import { unpackLz4Frame } from "../../unpack/lz4.ts";
import { unpackZstd } from "../../unpack/zstd/unpack.ts";
import { type Flat, listIn, numberAt, numberIn, tableIn } from "./flat.ts";
import { packedPart, type Part, partAt } from "./parts.ts";
import type { Field } from "./schema.ts";
import type { Layout } from "./types.ts";

export type Vector = {
    readonly field: Field;
    readonly length: number;
    /** Whether some of the values are null, which the first part says of each. */
    readonly hasGaps: boolean;
    readonly parts: readonly Part[];
    readonly fields: readonly Vector[];
};

/** How many parts a layout has. Views have as many more as the batch says. */
function partsIn(layout: Layout): number {
    switch (layout.kind) {
        case "nothing":
        case "runs":
            return 0;
        case "struct":
        case "fixedList":
            return 1;
        case "bytes":
        case "listViews":
            return 3;
        case "union":
            return layout.isDense ? 2 : 1;
        default:
            return 2;
    }
}

/**
 * Gives each field what is its own of a batch, where the parts of all fields stand one after the other from a place on.
 * `keeping` counts what they take in memory while they are unpacked.
 */
export function vectorsOf(
    fields: readonly Field[],
    batch: Flat,
    read: Reading,
    body: number,
    keeping: Keeping,
): Vector[] {
    const { view } = batch;
    const packing = tableIn(batch, 3);
    const unpack = packing && (numberIn(packing, 0, 1) === 0 ? unpackLz4Frame : unpackZstd);
    /** The next one of a list in which each has so many bytes. */
    const following = (number: number, width: number) => {
        const { length, start } = listIn(batch, number);
        let next = 0;
        return () => {
            if (next === length) throw broken();
            next += 1;
            return start + (next - 1) * width;
        };
    };
    const [nextNode, nextPart, nextCount] = [following(1, 16), following(2, 16), following(4, 8)];

    const vectorOf = (field: Field): Vector => {
        const node = nextNode();
        const layout = field.dictionary?.places ?? field.layout;
        const canHaveGaps = !["nothing", "runs", "union"].includes(layout.kind);
        const more = layout.kind === "views" ? numberAt(view, nextCount(), 8) : 0;
        if (more < 0) throw broken();
        const parts = Array.from({ length: partsIn(layout) + more }, () => {
            const place = nextPart();
            const size = numberAt(view, place + 8, 8);
            const part = partAt(read, body + numberAt(view, place, 8), size);
            return unpack && size > 0 ? packedPart(part, size, unpack, keeping.part()) : part;
        });
        return {
            field,
            length: numberAt(view, node, 8),
            hasGaps: canHaveGaps && numberAt(view, node + 8, 8) !== 0,
            parts,
            // Fields in the values of a dictionary come with the dictionary.
            fields: field.dictionary ? [] : field.fields.map(vectorOf),
        };
    };
    return fields.map(vectorOf);
}
