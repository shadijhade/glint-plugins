// Tests how packed Arrow files are read: one block after the other, and only as far as somebody looks.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Cell } from "../data/values.ts";
import { openSource } from "../readers/open.ts";
import { ALL, rowsIn, texts, wholes } from "./arrow-columns.ts";
import { arrow, type Column, numbers } from "./arrow.ts";
import { BROKEN, type Bytes, fromBase64, joined, lowFirst } from "./bytes.ts";
import { readDamaged, withFile } from "./open.ts";

const WAYS = ["lz4", "zstd"] as const;
type Packs = Record<(typeof WAYS)[number], (bytes: Bytes) => Bytes>;

/** What an LZ4 frame begins with whose blocks have 64 KB and can repeat what stands in those before them. */
const FRAME = [0x04, 0x22, 0x4d, 0x18, 0x40, 0x40, 0xc0];

/** The least that a program can do to pack something: it says that all bytes are as they were. */
const asItWas: Packs = {
    lz4: (bytes) => joined([FRAME, lowFirst(bytes.length + 2 ** 31, 4), bytes, [0, 0, 0, 0]]),
    zstd: (bytes) => {
        const head = [0x28, 0xb5, 0x2f, 0xfd, 0xa0];
        return joined([head, lowFirst(bytes.length, 4), lowFirst(bytes.length * 8 + 1, 3), bytes]);
    },
};

/** The numbers from 0 to 99, a thousand times. */
const NUMBERS = wholes(
    "a",
    Array.from({ length: 100_000 }, (_, row) => row % 100),
);

/** What follows the four bits that a length has at first in LZ4. */
const restOf = (length: number): number[] =>
    length < 15 ? [] : [...Array(Math.floor((length - 15) / 255)).fill(255), (length - 15) % 255];

/**
 * Packs these numbers in blocks of 64 KB. The first hundred stand there, and all else repeats what is 400 bytes before.
 */
function repeating(bytes: Bytes): Bytes {
    const blocks: Bytes[] = [];
    for (let at = 0; at < bytes.length; at += 65_536) {
        const block = bytes.subarray(at, at + 65_536);
        const first = block.subarray(0, at === 0 ? 400 : 0);
        // The last five bytes of a block have to stand there themselves, and four are repeated at least.
        const more = block.length - first.length - 5 - 4;
        const token = first.length > 0 ? 0xff : 0x0f;
        const last = [0x50, ...block.subarray(-5)];
        const packed = joined([[token], restOf(first.length), first, lowFirst(400, 2), restOf(more), last]);
        blocks.push(lowFirst(packed.length, 4), packed);
    }
    return joined([FRAME, ...blocks, [0, 0, 0, 0]]);
}

/** The same numbers by `zstdCompressSync` of Node 26 with libzstd 1.5.7, with level 19 and a window of 128 KB. */
const ZSTD = fromBase64(`
KLUv/YA4gBoGAGQFAAYZKBIQuN4N/P///9+ZVVVVVVXFlgIfACIAIwDXPXfcb7e9dtpnlz122F93vXXWV1c9ddRPN7100kcfn7jEIw7xhzu84QxfuMIT
jvCDG7zgBB+4wAMO8N997533XWf5ylWecpSf3OQlJ/nIRR5ykH/c4x3n+MY1nnGMX9ziFacILzrRhy70oAP95z7vOc93rvOc4/zmNq85zWcu85jD/OUu
bwkBAJBt/pP5mgJUAAAAAQD9//P+uQYCTAAACCQBAPz/ORACPQAAAAEAfdoDIA==
`);

const inBlocks: Packs = { lz4: repeating, zstd: () => ZSTD };

test("packed values are unpacked, also those of a dictionary", async () => {
    const cities: Column = { name: "city", type: 5, dictionary: 3, length: 2, parts: [ALL, numbers([1, 0], 4)] };
    const words = [[{ id: 3, values: texts("", ["Oslo", "Rome"]) }]];
    for (const way of WAYS) {
        const columns = [wholes("a", [1, 2]), texts("b", ["one", "two"]), cities];
        assert.deepEqual(await rowsIn(columns, { pack: { way, packed: asItWas[way] }, words }), [
            [1n, "one", "Rome"],
            [2n, "two", "Oslo"],
        ]);
    }
});

test("each block can repeat what stands in those before it", async () => {
    for (const way of WAYS) {
        const rows = await rowsIn([NUMBERS], { pack: { way, packed: inBlocks[way] } });
        assert.equal(rows.length, 100_000);
        assert.ok(rows.every(([cell], row) => cell === BigInt(row % 100)));
    }
});

test("the first rows are there although a later block is broken", async () => {
    for (const way of WAYS) {
        const pack = { way, packed: (bytes: Bytes) => inBlocks[way](bytes).slice(0, -30) };
        const cells: Cell[] = [];
        const reading = withFile("a.arrow", arrow([[NUMBERS]], { pack }), async (item) => {
            const { tables } = await openSource(item, { most: Infinity, watch: async () => {} });
            for await (const piece of tables[0].rows([0])) for (const [cell] of piece) cells.push(cell);
        });
        await assert.rejects(reading, { message: BROKEN });
        assert.ok(cells.length > 16_000 && cells.length < 100_000);
        assert.ok(cells.every((cell, row) => cell === BigInt(row % 100)));
    }
});

test("values can stand in any order in a packed part", async () => {
    const [, all] = NUMBERS.parts;
    const places = [300_004, 100_000, 399_984, 0, 200_020];
    const views = places.map((at) =>
        joined([lowFirst(16, 4), all.subarray(at, at + 4), lowFirst(0, 4), lowFirst(at, 4)]),
    );
    const seen: Column = { type: 23, length: places.length, parts: [ALL, joined(views), all], more: 1 };
    for (const way of WAYS) {
        const packed = (bytes: Bytes) => (bytes === all ? inBlocks : asItWas)[way](bytes);
        assert.deepEqual(
            await rowsIn([seen], { pack: { way, packed } }),
            places.map((at) => [all.slice(at, at + 16)]),
        );
    }
});

test("whatever byte of a packed file is wrong, it is read or refused with a sentence", async () => {
    const seen: Column = {
        name: "seen",
        type: 24,
        length: 2,
        parts: [ALL, new Uint8Array(32), new Uint8Array(5)],
        more: 1,
    };
    for (const way of WAYS) {
        const pack = { way, packed: asItWas[way] };
        await readDamaged("a.arrow", arrow([[texts("text", ["one", "two"]), seen]], { pack }));
    }
});
