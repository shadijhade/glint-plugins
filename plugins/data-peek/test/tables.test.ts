// Tests the preview "Tables".

import assert from "node:assert/strict";
import { test } from "node:test";
import { utf8 } from "./bytes.ts";
import { NOTES, SHOP } from "./databases.ts";
import { at, choicesIn, started, tablesIn } from "./pages.ts";
import { parquet, TEXT, TYPE, wideWithFault } from "./parquet.ts";

test("a database shows its first table that has rows, the types of its columns, and which tables there are", async () => {
    const glint = await started({ "shop.db": SHOP });
    const page = await glint.preview("Tables", at("shop.db"));
    assert.equal(page.fields.Table, "1");
    assert.deepEqual(choicesIn(page, "Table"), [
        "settings (0 rows)",
        "customers (4 rows)",
        "orders (5 rows)",
        "totals (view)",
        "faulty (view)",
    ]);
    assert.deepEqual(tablesIn(page), {
        "id,name,city": [
            ["1", "Ada", "Oslo"],
            ["2", "Bob", "Rome"],
            ["3", "Cem", "Oslo"],
            ["4", "Dora", null],
        ],
        "Name,Type": [
            ["id", "INTEGER"],
            ["name", "TEXT"],
            ["city", "TEXT"],
        ],
    });
    assert.deepEqual(page.facts, { Rows: 4, Columns: 3, Kind: "SQLite" });
});

test("another table is shown when it is chosen, and a view is worked out then", async () => {
    const glint = await started({ "shop.db": SHOP });
    const page = await glint.preview("Tables", at("shop.db"));
    await page.fill("Table", "3");
    assert.deepEqual(page.rows, [
        ["Ada", 1205.75],
        ["Bob", 100],
        ["Cem", 7],
    ]);
    assert.equal(choicesIn(page, "Table")[3], "totals (3 rows)");
    await page.fill("Table", "0");
    assert.ok(page.texts.includes("There are no rows in it."));
    assert.deepEqual(page.rows, [
        ["name", "TEXT"],
        ["value", "TEXT"],
    ]);
});

test("a view that can't be read says why, and the others are still there", async () => {
    const glint = await started({ "shop.db": SHOP });
    const page = await glint.preview("Tables", at("shop.db"));
    await page.fill("Table", "4");
    assert.ok(page.texts.includes("The view “faulty” can't be read. There is no function “soundex”"));
    await page.fill("Table", "2");
    assert.equal(page.rows.length, 5);
});

test("a double click on a row shows all of its values, also those that are too long for the row", async () => {
    const fields = [
        { name: "id", kind: TYPE.int32 },
        { name: "text", often: "optional" as const, ...TEXT },
    ];
    const long = "a long text ".repeat(100);
    const glint = await started({ "a.parquet": await parquet(fields, [{ id: 1, text: utf8(long) }, { id: 2 }]) });
    const page = await glint.preview("Tables", at("a.parquet"));
    assert.equal(page.rows[0][1], `${long.slice(0, 300)}…`);
    await page.open(0);
    assert.equal(page.facts.text, long);
    await page.open(1);
    assert.match(page.texts.join("\n"), /^Without a value.* text$/m);
});

test("only the first 100 rows are shown, with how many there are", async () => {
    const rows = Array.from({ length: 250 }, (_, n) => ({ n }));
    const glint = await started({ "a.parquet": await parquet([{ name: "n", kind: TYPE.int32 }], rows) });
    const page = await glint.preview("Tables", at("a.parquet"));
    assert.equal(page.rows.length, 100);
    assert.equal(page.facts.Rows, 250);
    assert.equal(page.facts.Kind, "Parquet");
});

test("the first 100 of too many columns are shown, and a note says so", async () => {
    const names = Array.from({ length: 130 }, (_, n) => `c${n}`);
    const fields = names.map((name) => ({ name, kind: TYPE.int32 }));
    const row = Object.fromEntries(names.map((name, n) => [name, n]));
    const glint = await started({ "a.parquet": await parquet(fields, [row]) });
    const page = await glint.preview("Tables", at("a.parquet"));
    assert.equal(page.rows[0].length, 100);
    assert.ok(page.texts.includes("These are the first 100 of 130 columns"));
    assert.equal(tablesIn(page)["Name,Type"].length, 130);
});

test("where a column can't be read, the page has some of those before it, and says why there are no more", async () => {
    const glint = await started({ "a.parquet": await wideWithFault() });
    const page = await glint.preview("Tables", at("a.parquet"));
    assert.deepEqual(
        page.rows[0],
        Array.from({ length: 16 }, (_, n) => `text ${n}.`),
    );
    assert.ok(page.texts.includes("These are the first 16 of 40 columns"));
    assert.ok(page.texts.includes("The file is broken, or a part of it is missing"));
    assert.equal(tablesIn(page)["Name,Type"].length, 40);
});

test("ids and years have no groups of digits, and numbers that Glint can't hold exactly keep all of theirs", async () => {
    const fields = ["CustomerID", "year", "amount", "large"].map((name) => ({ name, kind: TYPE.int64 }));
    const row = { CustomerID: 1234567, year: 2026, amount: 1234567, large: 9007199254740993n };
    const glint = await started({ "a.parquet": await parquet(fields, [row]) });
    const page = await glint.preview("Tables", at("a.parquet"));
    assert.deepEqual(page.rows, [["1234567", "2026", 1234567, "9007199254740993"]]);
});

test("a file that breaks off shows the rows that can be read, and says that there are more", async () => {
    const broken = SHOP.slice();
    // The fourth page of 512 bytes has the orders.
    broken.fill(0xff, 3 * 512, 4 * 512);
    const glint = await started({ "shop.db": broken });
    const page = await glint.preview("Tables", at("shop.db"));
    assert.equal(page.rows.length, 4);
    await page.fill("Table", "2");
    assert.ok(page.texts.includes("The file is broken, or a part of it is missing"));
});

test("a file that is no database is said to be none", async () => {
    const glint = await started({
        "notes.db": "Dear diary",
        "empty.sqlite": "",
        "secret.db": crypto.getRandomValues(new Uint8Array(8192)),
        "a.parquet": "PAR",
        "half.db": SHOP.subarray(0, 60),
        "tiny.db": NOTES,
    });
    const expected = {
        "notes.db": "This is no SQLite database",
        "empty.sqlite": "There is nothing in this file",
        "secret.db": "This SQLite database is encrypted, or it is something else",
        "a.parquet": "This is no Parquet file",
        "half.db": "The file is broken, or a part of it is missing",
    };
    for (const [name, message] of Object.entries(expected)) {
        await assert.rejects(glint.preview("Tables", at(name)), { message }, name);
    }
    assert.equal((await glint.preview("Tables", at("tiny.db"))).rows.length, 2);
});
