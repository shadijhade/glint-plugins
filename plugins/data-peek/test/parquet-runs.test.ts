// Tests the small numbers in runs of which a part is missing in a Parquet file.

import assert from "node:assert/strict";
import { test } from "node:test";
import { runsOf } from "../readers/parquet/runs.ts";
import { BROKEN, type Bytes } from "./bytes.ts";
import { opened } from "./open.ts";
import { parquet, TEXT } from "./parquet.ts";

test("numbers that are cut off are broken, and no zeros", () => {
    const [different, repeated] = [Uint8Array.of(0b11, 1, 2, 3, 4, 5, 6, 7, 8), Uint8Array.of(4 << 1, 0x34, 0x12)];
    assert.deepEqual(Array.from(runsOf(different, 8)(8)), [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.deepEqual(Array.from(runsOf(repeated, 16)(4)), Array(4).fill(0x1234));

    for (let end = 0; end < different.length; end += 1) {
        assert.throws(() => runsOf(different.subarray(0, end), 8)(8), { message: BROKEN }, `${end} bytes`);
    }
    for (let end = 0; end < repeated.length; end += 1) {
        assert.throws(() => runsOf(repeated.subarray(0, end), 16)(4), { message: BROKEN }, `${end} bytes`);
    }
    assert.throws(() => runsOf(different, 33), { message: BROKEN });
});

test("what only fills up the last group of eight can be left out, as some programs do", async () => {
    // Five numbers with a byte for each, and nothing for the other three.
    const five = Uint8Array.of(0b11, 1, 2, 3, 4, 5);
    const take = runsOf(five, 8);
    assert.deepEqual([...Array.from(take(2)), ...Array.from(take(3))], [1, 2, 3, 4, 5]);
    assert.throws(() => runsOf(five, 8)(6), { message: BROKEN });

    const rows = ["Oslo", "Rome", "Bern"].map((city) => ({ city }));
    /** The first page is the dictionary. In the second one, three places take six bits of two bytes. */
    let pages = 0;
    const pack = (bytes: Bytes) => ((pages += 1) === 1 ? bytes : bytes.slice(0, -1));
    const { tables } = await opened(
        "a.parquet",
        await parquet([{ name: "city", ...TEXT }], rows, { hasDictionary: true, pack }),
    );
    assert.equal(pages, 2);
    assert.deepEqual(tables.a.rows, [["Oslo"], ["Rome"], ["Bern"]]);
});
