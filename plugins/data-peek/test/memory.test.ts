// Tests that the memory is enough: what isn't needed any more is given back, and wide tables come in parts.

import assert from "node:assert/strict";
import { test } from "node:test";
import { counting, left } from "../data/memory.ts";
import type { Table } from "../data/table.ts";
import type { Rows } from "../data/values.ts";
import { inGroups } from "../pages/groups.ts";
import { openSource } from "../readers/open.ts";
import { answerTo } from "../sql/ask.ts";
import { texts, wholes } from "./arrow-columns.ts";
import { arrow } from "./arrow.ts";
import { utf8 } from "./bytes.ts";
import { withFile } from "./open.ts";
import { parquet, TEXT, TYPE } from "./parquet.ts";

/** Reads the first piece of some rows, and no other one. */
async function begun(rows: Rows): Promise<unknown> {
    for await (const piece of rows) return piece;
}

test("behind a question nothing stays in memory, also if it ends early or goes wrong", async () => {
    const numbers = Array.from({ length: 5000 }, (_, row) => row);
    const words = numbers.map((n) => `word ${n % 7}`);
    const fields = [
        { name: "n", kind: TYPE.int32 },
        { name: "word", ...TEXT },
    ];
    const rows = numbers.map((n) => ({ n, word: utf8(words[n]) }));
    const files = {
        "a.parquet": await parquet(fields, rows, { hasDictionary: true, rowsInPage: 1000 }),
        "a.arrow": arrow([[wholes("n", numbers), texts("word", words)]]),
    };
    const before = left();
    for (const [name, data] of Object.entries(files)) {
        await withFile(name, data, async (item) => {
            let least = before;
            const watch = async () => void (least = Math.min(least, left()));
            const file = { name: "a", ...(await openSource(item, { most: Infinity, watch })) };
            for (const question of [
                "SELECT * FROM a",
                "SELECT * FROM a ORDER BY word, n DESC",
                "SELECT * FROM a JOIN a b USING (n) LIMIT 1",
                "SELECT word, count(DISTINCT n), group_concat(n) FROM a GROUP BY word",
                "SELECT * FROM a WHERE n IN (SELECT n + 1 FROM a) UNION SELECT 0, ''",
            ]) {
                await begun(answerTo(question, [file], watch).rows());
                assert.equal(left(), before, `${name}: ${question}`);
            }
            assert.ok(least < before);
            const wrong = answerTo("SELECT word -> 'a' FROM a ORDER BY n", [file], watch);
            await assert.rejects(begun(wrong.rows()), /“word 0” is no JSON/);
            assert.equal(left(), before);
        });
    }
});

test("columns that don't fit into the memory together are read some after the others", async () => {
    const wide: Table = { name: "wide", columns: [], isByColumns: true, rows: async function* () {} };
    const read: number[][] = [];
    /** Reads columns of which so many fit into the memory. */
    const readUpTo = (most: number) => async (columns: readonly number[]) => {
        const keeping = counting();
        try {
            keeping.part().grow((left() / most) * columns.length);
        } finally {
            keeping.clear();
        }
        read.push([...columns]);
    };
    await inGroups(wide, 40, readUpTo(5));
    assert.deepEqual(read.flat(), [...Array(40).keys()]);
    assert.ok(read.every(({ length }) => length > 1 && length <= 5));

    const shortage = {
        message: "There isn't enough memory for so much at once. Ask with SQL for fewer rows or columns",
    };
    await assert.rejects(inGroups(wide, 40, readUpTo(0.5)), shortage);
    // A file with whole rows would have to be read anew for each group.
    await assert.rejects(inGroups({ ...wide, isByColumns: false }, 40, readUpTo(5)), shortage);
});
