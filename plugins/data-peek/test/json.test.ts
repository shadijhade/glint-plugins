// Tests how JSON files are read, with a value on each line or a single one. The rows are objects with various names.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Cell } from "../data/values.ts";
import { openSource } from "../readers/open.ts";
import { opened, openedInParts, rowsOf, withFile } from "./open.ts";

const json = (value: string): Cell => ({ json: value });

/** The columns and the rows of a file with a JSON value in each line. */
async function tableIn(...lines: string[]) {
    const { tables } = await opened("a.jsonl", lines.join("\n"));
    return tables.a;
}

test("each line is a row, and the columns are all names that come", async () => {
    const text = `{"id":1,"name":"Ada","price":1.5,"paid":true,"tags":["a","b"]}\r
{"id":2,"extra":null,"price":2.25,"at":{"city":"Oslo"}}\r
\r
{"name":"Bob"}`;
    assert.deepEqual(await opened("people.ndjson", text), {
        kind: "JSON lines",
        facts: { Encoding: "UTF-8" },
        notes: [],
        tables: {
            people: {
                columns: [
                    "id integer",
                    "name text",
                    "price real",
                    "paid boolean",
                    "tags json",
                    "extra null",
                    "at json",
                ],
                rows: [
                    [1n, "Ada", 1.5, true, json('["a","b"]'), null, null],
                    [2n, null, 2.25, null, null, null, json('{"city":"Oslo"}')],
                    [null, "Bob", null, null, null, null, null],
                ],
            },
        },
    });
});

test("a file with one array has one table, and an object with arrays one for each of them", async () => {
    const { kind, tables } = await opened("cities.json", '[{"id":1,"city":"Oslo"},\n {"id":2,"city":null}]');
    assert.equal(kind, "JSON");
    assert.deepEqual(tables, {
        cities: {
            columns: ["id integer", "city text"],
            rows: [
                [1n, "Oslo"],
                [2n, null],
            ],
        },
    });
    const shop = '{"about":"x","users":[{"id":1},{"id":2}],"shop":{"orders":[{"n":5}],"names":["a"]},"none":[]}';
    assert.deepEqual((await opened("shop.json", shop)).tables, {
        users: { columns: ["id integer"], rows: [[1n], [2n]] },
        orders: { columns: ["n integer"], rows: [[5n]] },
    });
});

test("an object without arrays is a row itself, and so is each of several ones", async () => {
    const { tables } = await opened("settings.json", '{"size":3,"in":{"a":1}}');
    assert.deepEqual(tables.settings, { columns: ["size integer", "in json"], rows: [[3n, json('{"a":1}')]] });
    assert.deepEqual((await opened("a.json", '{"a":1}\n{\n"a":2}{"a":3}')).tables.a.rows, [[1n], [2n], [3n]]);
});

test("rows can be arrays or single values", async () => {
    assert.deepEqual(await tableIn('[1,"a"]', '[2,"b",true]'), {
        columns: ["column1 integer", "column2 text", "column3 boolean"],
        rows: [
            [1n, "a", null],
            [2n, "b", true],
        ],
    });
    assert.deepEqual(await tableIn("1", '"a"', "null"), { columns: ["value mixed"], rows: [[1n], ["a"], [null]] });
});

test("numbers keep all their digits", async () => {
    const whole = ["9007199254740993", "-12345678901234567890"];
    assert.deepEqual(await tableIn(...whole.map((number) => `{"n":${number}}`)), {
        columns: ["n integer"],
        rows: whole.map((number) => [BigInt(number)]),
    });
    const { rows } = await tableIn('{"n":0.1}', '{"n":1.50}', '{"n":0.12345678901234567890}', '{"n":1e400}');
    assert.deepEqual(rows, [
        [0.1],
        [{ decimal: "1.50" }],
        [{ decimal: "0.12345678901234567890" }],
        [{ decimal: "1e400" }],
    ]);
});

test("texts and names are what is meant by their signs", async () => {
    assert.deepEqual(await tableIn(String.raw`{"caf\u00e9":"a\n\"b\" \ud83d\ude00 \\","__proto__":1}`), {
        columns: ["café text", "__proto__ integer"],
        rows: [['a\n"b" 😀 \\', 1n]],
    });
    // The last of two values with the same name counts, and a column can't be without a name.
    assert.deepEqual(await tableIn('{"a":1,"a":2,"":3}'), {
        columns: ["a integer", "column2 integer"],
        rows: [[2n, 3n]],
    });
});

test("nested values stand on one line, and texts in them stay as they are", async () => {
    const text = '[{"a": {\n    "b": [1,\n  2],\n    "c": "x  \\n y"\n  }}]';
    const [[cell]] = (await opened("a.json", text)).tables.a.rows;
    assert.ok(cell !== null && typeof cell === "object" && "json" in cell);
    assert.ok(!cell.json.includes("\n"));
    assert.deepEqual(JSON.parse(cell.json), { b: [1, 2], c: "x  \n y" });
});

test("lines that aren't JSON are left out, and a note says where the first one is", async () => {
    const { notes, tables } = await opened("a.jsonl", '{"a":1}\n\nnot json\n{"a":2}\n{"a":');
    assert.deepEqual(notes, ["2 lines aren't JSON and are left out. The first one is line 3"]);
    assert.deepEqual(tables.a.rows, [[1n], [2n]]);
    // What Python writes for numbers that are none is known.
    const { rows } = await tableIn('{"a":NaN,"b":-Infinity,"c":"NaN"}', '{"a":1.5,"b":2.5}');
    assert.deepEqual(rows, [
        [null, null, "NaN"],
        [1.5, 2.5, null],
    ]);
});

test("a value of several megabytes is read to its end, and one that is far too long is refused", async () => {
    const long = '"a line"\n'.repeat(500_000);
    const { rows } = await tableIn(JSON.stringify({ id: 1, text: long }), '{"id":2,"text":"end"}');
    assert.deepEqual([rows.length, rows[1]], [2, [2n, "end"]]);
    assert.ok(rows[0][1] === long);
    for (const file of ["a.json", "a.jsonl"]) {
        await assert.rejects(opened(file, `[{"id":1},{"text":"${"a".repeat(2 ** 24 + 2 ** 17)}"}]`), {
            message: "A part of the file is too large to be read here",
        });
    }
});

test("a file that is no JSON says so, with the line at which it isn't any more", async () => {
    const messages = {
        '[{"a":1},\n{"a":2},\n{"a":x}]': "Line 3 isn't JSON",
        '[{"a":1},\n{"a":2': "Line 2 isn't JSON",
        "": "There is nothing in this file",
        "[]": "There are no tables in it",
        "{}": "There are no tables in it",
    };
    for (const [text, message] of Object.entries(messages)) await assert.rejects(opened("a.json", text), { message });
    await assert.rejects(tableIn("not json", "neither"), { message: "It isn't JSON" });
});

test("a column that comes far down is found, unless only the beginning is looked at", async () => {
    const lines = Array.from({ length: 5000 }, (_, id) => `{"id":${id}}`);
    const { columns, rows } = await tableIn(...lines, '{"id":5000,"late":true}');
    assert.deepEqual(columns, ["id integer", "late boolean"]);
    assert.deepEqual(rows.at(-1), [5000n, true]);
});

test("what comes far down stays as it is, though the numbers at the beginning have decimals", async () => {
    const values = [...Array(5000).fill("0.5"), "7", '"x"', "true", '{"y":1}'];
    const rows = await withFile("a.jsonl", values.map((value) => `{"n":${value}}`).join("\n"), async (item) => {
        const { tables } = await openSource(item, { most: 1, watch: async () => {} });
        return rowsOf(tables[0], [0]);
    });
    assert.deepEqual(rows.slice(4999), [[0.5], [{ decimal: "7" }], ["x"], [true], [json('{"y":1}')]]);
});

/** Two rows by the module `json` of Python 3.13, one line each and as a list with an indent of 2. */
const PYTHON_LINES = `{"id": 1, "name": "Zo\\u00eb \\ud83d\\ude00", "ratio": 0.30000000000000004, "more": {"a": [1, null]}}
{"id": 2, "name": null, "ratio": 1e-07, "more": {}}
`;
const PYTHON = `[
  {
    "id": 1,
    "name": "Zoë 😀",
    "ratio": 0.30000000000000004,
    "more": {
      "a": [
        1,
        null
      ]
    }
  },
  {
    "id": 2,
    "name": null,
    "ratio": 1e-07,
    "more": {}
  }
]`;

test("files that another program wrote are read, wherever a part of them ends", async () => {
    for (const [name, text] of [
        ["a.jsonl", PYTHON_LINES],
        ["a.json", PYTHON],
    ]) {
        const whole = await opened(name, text);
        const [first, second] = whole.tables.a.rows;
        assert.deepEqual(first.slice(0, 3), [1n, "Zoë 😀", 0.30000000000000004]);
        // A number that would be written in another way here keeps the way of the file.
        assert.deepEqual(second, [2n, null, { decimal: "1e-07" }, json("{}")]);
        for (const size of [1, 2, 3, 7, 16]) assert.deepEqual(await openedInParts(name, text, size), whole);
    }
});
