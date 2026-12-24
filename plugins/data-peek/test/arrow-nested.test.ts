// Tests how the columns of Arrow files are read whose values are made of others, and rows that take much memory.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Cell } from "../data/values.ts";
import { ALL, integer, rowsIn, texts, wholes } from "./arrow-columns.ts";
import { arrow, bits, type Column, numbers } from "./arrow.ts";
import { int, short, table } from "./flat.ts";
import { opened, piecesIn, sumOf } from "./open.ts";

const json = (value: string): Cell => ({ json: value });

test("lists, maps and structs become JSON", async () => {
    const items = wholes("item", [1, 2, 3, 4]);
    const pairs: Column = {
        name: "entries",
        type: 13,
        length: 2,
        parts: [ALL],
        fields: [texts("key", ["a", 'b"']), wholes("value", [1, 2])],
    };
    const { tables } = await opened(
        "a.arrow",
        arrow([
            [
                { name: "list", type: 12, length: 2, parts: [ALL, numbers([0, 1, 4], 4)], fields: [items] },
                {
                    name: "far",
                    type: 21,
                    length: 2,
                    gaps: 1,
                    parts: [bits([0, 1]), numbers([0, 1, 1], 8)],
                    fields: [items],
                },
                { name: "two", type: 16, about: table({ 0: int(2) }), length: 2, parts: [ALL], fields: [items] },
                // The lists of a view can lie in any order, and share their items.
                {
                    name: "view",
                    type: 25,
                    length: 2,
                    parts: [ALL, numbers([2, 0], 4), numbers([2, 3], 4)],
                    fields: [items],
                },
                { name: "map", type: 17, length: 2, parts: [ALL, numbers([0, 2, 2], 4)], fields: [pairs] },
                {
                    name: "struct",
                    type: 13,
                    length: 2,
                    gaps: 1,
                    parts: [bits([1, 0])],
                    fields: [texts("a", ["x", "y"]), wholes("b", [5, 6])],
                },
            ],
        ]),
    );
    assert.deepEqual(tables.a.columns, [
        "list list<int32>",
        "far list<int32>",
        "two list<int32>",
        "view list<int32>",
        "map map<string, int32>",
        "struct struct<a: string, b: int32>",
    ]);
    assert.deepEqual(tables.a.rows, [
        [json("[1]"), null, json("[1,2]"), json("[3,4]"), json('{"a":1,"b\\"":2}'), json('{"a":"x","b":5}')],
        [json("[2,3,4]"), json("[]"), json("[3,4]"), json("[1,2,3]"), json("{}"), null],
    ]);
});

test("values of several types in one column, and those that come several times in a row, are what they stand for", async () => {
    /** The numbers that the types have in the first part. */
    const numbersOfTypes = { count: 2, bytes: numbers([5, 7], 4) };
    const fields = [texts("t", ["a", "b", "c"]), wholes("n", [1, 2, 3])];
    const runs = { name: "run_ends", type: 2, about: integer(2), length: 2, parts: [ALL, numbers([2, 3], 2)] };
    const rows = await rowsIn([
        {
            type: 14,
            about: table({ 0: short(0), 1: numbersOfTypes }),
            length: 3,
            parts: [Uint8Array.of(5, 7, 5)],
            fields,
        },
        {
            type: 14,
            about: table({ 0: short(1), 1: numbersOfTypes }),
            length: 3,
            parts: [Uint8Array.of(7, 7, 5), numbers([2, 0, 1], 4)],
            fields,
        },
        { type: 22, length: 3, parts: [], fields: [runs, texts("values", ["yes", "no"])] },
    ]);
    assert.deepEqual(rows, [
        ["a", 3n, "yes"],
        [2n, 1n, "yes"],
        ["c", "b", "no"],
    ]);
});

test("a list can have very many values of several types", async () => {
    const items = 150_000;
    const union: Column = {
        type: 14,
        about: table({ 0: short(0), 1: { count: 1, bytes: numbers([5], 4) } }),
        length: items,
        parts: [new Uint8Array(items).fill(5)],
        fields: [{ type: 1, length: items, parts: [] }],
    };
    const list = { type: 12, length: 1, parts: [ALL, numbers([0, items], 4)], fields: [union] };
    assert.deepEqual(await rowsIn([list]), [[json(`[${Array(items).fill("null").join()}]`)]]);
});

test("a value that comes several times in a row is in all of these rows, however many there are", async () => {
    const places = Array.from({ length: 2000 }, (_, at) => at);
    const ends = wholes(
        "run_ends",
        places.map((at) => (at + 1) * 3),
    );
    const rows = await rowsIn([{ type: 22, length: 6000, parts: [], fields: [ends, wholes("values", places)] }]);
    assert.equal(rows.length, 6000);
    assert.ok(rows.every(([cell], row) => cell === BigInt(Math.floor(row / 3))));
});

test("rows with pictures in them, or with thousands of values, come in small pieces", async () => {
    // Each row takes a megabyte of memory or more. Values that are nothing take none in the file.
    const [length, items] = [6, 40_000];
    const nothing: Column = { name: "item", type: 1, length: length * items, parts: [] };
    const places = Array.from({ length: length + 1 }, (_, row) => row);
    const starts = numbers(
        places.map((row) => row * items),
        4,
    );
    const megabytes = numbers(
        places.map((row) => row << 20),
        4,
    );
    const pictures: Column = { type: 4, length, parts: [ALL, megabytes, new Uint8Array(length << 20)] };
    const columns: Column[] = [
        pictures,
        { type: 13, length, parts: [ALL], fields: [pictures] },
        { type: 15, about: table({ 0: int(1 << 20) }), length, parts: [ALL, new Uint8Array(length << 20)] },
        { type: 12, length, parts: [ALL, starts], fields: [nothing] },
        { type: 16, about: table({ 0: int(items) }), length, parts: [ALL], fields: [nothing] },
        {
            type: 25,
            length,
            parts: [
                ALL,
                starts,
                numbers(
                    Array.from(places, () => items),
                    4,
                ),
            ],
            fields: [nothing],
        },
    ];
    for (const column of columns) {
        const pieces = await piecesIn("a.arrow", arrow([[column]]));
        assert.ok(Math.max(...pieces) <= 4, `${column.type}: ${pieces.join()}`);
        assert.equal(sumOf(pieces), length);
    }
});

test("a single list with millions of values is too large", async () => {
    const items = 3_000_000;
    const list = {
        type: 12,
        length: 1,
        parts: [ALL, numbers([0, items], 4)],
        fields: [{ type: 1, length: items, parts: [] }],
    };
    await assert.rejects(rowsIn([list]), { message: "A part of the file is too large to be read here" });
});
