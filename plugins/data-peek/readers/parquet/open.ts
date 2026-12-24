// Opens a Parquet file. What is in it stands at its end, and the rows are in groups, in which each column is by itself.

import type { Item } from "glint";
import { readingOf } from "../../data/blocks.ts";
import { broken } from "../../data/broken.ts";
import { utf8From, viewOf } from "../../data/bytes.ts";
import { counting, type Keeping } from "../../data/memory.ts";
import { type Column, HEAVY, PIECE, type Source } from "../../data/table.ts";
import type { Rows } from "../../data/values.ts";
import { say } from "../../words.ts";
import { nestedTaker } from "./nested.ts";
import { type Chunk, type Portion, portionsOf } from "./pages.ts";
import { type Leaf, readShapes, type Shape } from "./schema.ts";
import { flatTaker, type Taker } from "./takers.ts";
import { numberIn, readStruct, type Struct, structIn, structsIn, textIn } from "./thrift.ts";
import { withTextsMarked } from "./unmarked.ts";

const encrypted = (): Error => new Error(say("It is encrypted, so nothing in it can be read without its key"));

export async function openParquet(item: Item): Promise<Source> {
    const read = readingOf(item);
    const end = await read(item.size - 8, 8);
    const mark = utf8From(end.subarray(4));
    if (mark === "PARE") throw encrypted();
    if (mark !== "PAR1") throw broken();
    const size = viewOf(end).getUint32(0, true);
    const { struct } = readStruct(await read(item.size - 8 - size, size));

    const writer = textIn(struct, 6);
    const groups = structsIn(struct, 4);
    const shapes = readShapes(withTextsMarked(structsIn(struct, 2), groups, writer));
    const rows = (wanted: readonly number[]) =>
        rowsOf(
            wanted.map((column) => shapes[column]),
            groups,
            (chunk, { part }) => portionsOf(read, item.size, chunk, [part(), part()]),
        );
    const table = {
        name: "",
        columns: shapes.map(columnOf),
        count: numberIn(struct, 3),
        isByColumns: true,
        rows,
    };
    return {
        kind: "Parquet",
        tables: [table],
        views: [],
        facts: [
            [say("Groups of rows"), groups.length],
            [say("Written by"), writer],
        ],
        notes: [],
    };
}

function columnOf({ name, type, leaves, list, parts }: Shape): Column {
    return { name, type, affinity: list || parts ? "text" : leaves[0].kind.affinity };
}

async function* rowsOf(
    shapes: readonly Shape[],
    groups: readonly Struct[],
    read: (chunk: Chunk, keeping: Keeping) => AsyncIterator<Portion>,
): Rows {
    const most = HEAVY / shapes.length;
    const keeping = counting();
    try {
        for (const group of groups) {
            const chunks = structsIn(group, 1);
            const columns = shapes.map((shape) => {
                const portions = shape.leaves.map((leaf) => read(chunkOf(chunks, leaf), keeping));
                return shape.list || shape.parts ? nestedTaker(shape, portions, most) : flatTaker(portions[0], most);
            });
            yield* inRows(columns, numberIn(group, 3) ?? 0);
            keeping.clear();
        }
    } finally {
        keeping.clear();
    }
}

/** Puts so many rows of a group together from its columns. */
async function* inRows(columns: readonly Taker[], count: number): Rows {
    for (let left = count; left > 0;) {
        let length = Math.min(left, PIECE);
        for (const { load } of columns) length = Math.min(length, await load(length));
        const cells = columns.map(({ take }) => take(length));
        yield Array.from({ length }, (_, row) => cells.map((column) => column[row]));
        left -= length;
    }
}

function chunkOf(chunks: readonly Struct[], leaf: Leaf): Chunk {
    const chunk = chunks[leaf.number];
    const about = chunk && structIn(chunk, 3);
    if (!about) throw chunk?.has(8) ? encrypted() : broken();
    const values = numberIn(about, 9) ?? 0;
    // Some programs write 0 where there is no dictionary.
    const start = Math.min(values, numberIn(about, 11) || values);
    return { leaf, start, count: numberIn(about, 5) ?? 0, codec: numberIn(about, 4) ?? 0 };
}
