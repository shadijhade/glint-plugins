// Tests that tables are written so that other programs read the same values.

import assert from "node:assert/strict";
import { test } from "node:test";
import { inPieces } from "../data/table.ts";
import type { Cell } from "../data/values.ts";
import { type Format, written } from "../data/write.ts";
import { opened } from "./open.ts";

async function textOf(format: Format, names: readonly string[], rows: Cell[][]): Promise<string> {
    const columns = names.map((name) => ({ name, type: "", affinity: "none" as const }));
    let text = "";
    for await (const part of written(format, columns, inPieces(rows))) text += part;
    return text;
}

/** One value of each kind that a cell can have. */
const ALL = ["whole", "real", "decimal", "text", "yes", "bytes", "nested", "nothing"];
const VALUES: Cell[] = [
    9223372036854775807n,
    0.1,
    { decimal: "1.50" },
    "Zoë",
    true,
    Uint8Array.of(0, 255),
    { json: '{"a":[1,2]}' },
    null,
];

test("CSV has each value to its last digit", async () => {
    assert.equal(
        await textOf("csv", ALL, [VALUES]),
        `${ALL.join(",")}\r\n9223372036854775807,0.1,1.50,Zoë,true,00FF,"{""a"":[1,2]}",\r\n`,
    );
});

test("CSV puts quotes around what would be read in another way", async () => {
    const texts = ['say "hi"', "a,b", "two\nlines", "two\r\nlines", " space", "space ", "", "plain; text"];
    assert.equal(
        await textOf(
            "csv",
            ["a,b", "c"],
            texts.map((text, row) => [text, BigInt(row)]),
        ),
        '"a,b",c\r\n"say ""hi""",0\r\n"a,b",1\r\n"two\nlines",2\r\n"two\r\nlines",3\r\n" space",4\r\n"space ",5\r\n"",6\r\nplain; text,7\r\n',
    );
    assert.equal(await textOf("tsv", ["a"], [["x\ty"], ["x,y"]]), 'a\r\n"x\ty"\r\nx,y\r\n');
});

test("a row with nothing in it stays a row", async () => {
    assert.equal(await textOf("csv", ["only"], [[null], ["x"], [null]]), 'only\r\n""\r\nx\r\n""\r\n');
    assert.equal(await textOf("csv", ["a", "b"], [[null, null]]), "a,b\r\n,\r\n");
});

test("JSON has a line for each row, and numbers stay as exact as they are", async () => {
    const object =
        '{"whole":9223372036854775807,"real":0.1,"decimal":1.50,"text":"Zoë","yes":true,"bytes":"00FF","nested":{"a":[1,2]},"nothing":null}';
    assert.equal(await textOf("json", ALL, [VALUES, VALUES]), `[\n${object},\n${object}\n]\n`);
    assert.equal(await textOf("jsonl", ALL, [VALUES, VALUES]), `${object}\n${object}\n`);
    assert.equal(
        await textOf("jsonl", ["a"], [[2], [1e21], [Infinity], [{ decimal: "-.5" }]]),
        '{"a":2.0}\n{"a":1e+21}\n{"a":9e999}\n{"a":-0.5}\n',
    );
});

test("two columns with the same name are two members of an object", async () => {
    assert.equal(await textOf("jsonl", ["id", "id", 'a"b'], [[1n, 2n, "x"]]), '{"id":1,"id_2":2,"a\\"b":"x"}\n');
});

test("a table without rows is a file that can be read", async () => {
    assert.equal(await textOf("csv", ["a", "b"], []), "a,b\r\n");
    assert.equal(await textOf("json", ["a"], []), "[]\n");
    assert.equal(await textOf("jsonl", ["a"], []), "");
});

test("what is written as CSV, TSV, JSON or JSON lines is read as the same table", async () => {
    const rows: Cell[][] = [
        [1n, 0.5, 'Zoë, a "poet"\nand more', "2026-10-01", null],
        [-9223372036854775808n, 1e-7, " spaces ", "2026-10-02", "x"],
        [3n, 1e300, "'", "1999-12-31", null],
    ];
    const names = ["id", "size", "text", "day", "rarely"];
    for (const format of ["csv", "tsv", "json", "jsonl"] as const) {
        const { tables } = await opened(`file.${format}`, await textOf(format, names, rows));
        const [{ columns, rows: read }] = Object.values(tables);
        assert.deepEqual(
            columns.map((column) => column.split(" ")[0]),
            names,
        );
        assert.deepEqual(read, rows, format);
    }
});
