// Tests how the columns of Parquet files are read whose values are made of others.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Cell } from "../data/values.ts";
import { opened } from "./open.ts";
import { type Field, LIST, parquet, struct, TEXT, TYPE, type Value } from "./parquet.ts";

const { int32 } = TYPE;

const MAP = { logical: struct({ 2: struct({}) }) };
const json = (value: string): Cell => ({ json: value });

test("lists, maps and structs become JSON, and an empty one is something else than none", async () => {
    const item: Field = { name: "element", often: "optional", kind: int32 };
    const fields: Field[] = [
        { name: "list", often: "optional", ...LIST, parts: [{ name: "list", often: "repeated", parts: [item] }] },
        {
            name: "map",
            often: "optional",
            ...MAP,
            parts: [
                {
                    name: "key_value",
                    often: "repeated",
                    parts: [
                        { name: "key", ...TEXT },
                        { name: "value", often: "optional", kind: TYPE.double },
                    ],
                },
            ],
        },
        {
            name: "place",
            often: "optional",
            parts: [
                { name: "city", ...TEXT },
                { name: "at", often: "optional", parts: [{ name: "x", kind: int32 }] },
            ],
        },
        // Something repeated without a list around it is one itself.
        { name: "old", often: "repeated", kind: int32 },
    ];
    const rows: { [name: string]: Value }[] = [
        {
            list: { list: [{ element: 1 }, { element: null }, { element: 3 }] },
            map: { key_value: [{ key: 'a "b"', value: 1.5 }, { key: "c" }] },
            place: { city: "Rome", at: { x: 1 } },
            old: [1, 2],
        },
        { list: { list: [] }, map: { key_value: [] }, place: { city: "Oslo" }, old: [] },
        { list: null, map: null, place: null, old: [3] },
    ];
    for (const isNew of [false, true]) {
        const { tables } = await opened("a.parquet", await parquet(fields, rows, { isNew, rowsInPage: 1 }));
        assert.deepEqual(tables.a.columns, [
            "list list<int32>",
            "map map<string, double>",
            "place struct<city: string, at: struct<x: int32>>",
            "old list<int32>",
        ]);
        assert.deepEqual(tables.a.rows, [
            [
                json("[1,null,3]"),
                json('{"a \\"b\\"":1.5,"c":null}'),
                json('{"city":"Rome","at":{"x":1}}'),
                json("[1,2]"),
            ],
            [json("[]"), json("{}"), json('{"city":"Oslo","at":null}'), json("[]")],
            [null, null, null, json("[3]")],
        ]);
    }
});

test("lists in lists keep apart what is empty and what isn't there", async () => {
    const inner: Field = {
        name: "element",
        often: "optional",
        ...LIST,
        parts: [{ name: "list", often: "repeated", parts: [{ name: "element", often: "optional", kind: int32 }] }],
    };
    const field: Field = { name: "all", ...LIST, parts: [{ name: "list", often: "repeated", parts: [inner] }] };
    const listed = (items: (number | null)[]) => ({ element: { list: items.map((element) => ({ element })) } });
    const rows = [
        { all: { list: [listed([1, 2]), listed([]), { element: null }, listed([null])] } },
        { all: { list: [] } },
        { all: { list: [listed([3])] } },
    ];
    const { tables } = await opened("a.parquet", await parquet([field], rows));
    assert.deepEqual(tables.a.rows, [[json("[[1,2],[],null,[null]]")], [json("[]")], [json("[[3]]")]]);
});

test("lists of the first years are told apart by the names in them, as the format says", async () => {
    const twoParts = [
        { name: "a", kind: int32 },
        { name: "b", kind: int32 },
    ];
    const fields: Field[] = [
        { name: "plain", ...LIST, parts: [{ name: "element", often: "repeated", kind: int32 }] },
        { name: "pairs", ...LIST, parts: [{ name: "element", often: "repeated", parts: twoParts }] },
        { name: "one", ...LIST, parts: [{ name: "array", often: "repeated", parts: [twoParts[0]] }] },
        { name: "own", ...LIST, parts: [{ name: "own_tuple", often: "repeated", parts: [twoParts[0]] }] },
    ];
    const row = {
        plain: { element: [1, 2] },
        pairs: { element: [{ a: 1, b: 2 }] },
        one: { array: [{ a: 1 }] },
        own: { own_tuple: [{ a: 1 }] },
    };
    const { tables } = await opened("a.parquet", await parquet(fields, [row]));
    assert.deepEqual(tables.a.rows, [["[1,2]", '[{"a":1,"b":2}]', '[{"a":1}]', '[{"a":1}]'].map(json)]);
});
