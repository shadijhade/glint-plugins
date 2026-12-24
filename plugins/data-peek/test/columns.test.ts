// Tests the preview "Columns".

import assert from "node:assert/strict";
import { test } from "node:test";
import { SHOP } from "./databases.ts";
import { at, choicesIn, started } from "./pages.ts";
import { parquet, TYPE, wideWithFault } from "./parquet.ts";

/** The bars on a page: what each stands for, and how often it is there. */
const barsIn = (blocks: readonly { bars?: [string, number][] }[]) =>
    blocks.flatMap(({ bars = [] }) => bars.map(([label, value]) => [label, value]));

const PEOPLE = `name,city,age,joined
Ada,Oslo,36,2024-05-01
Bob,Rome,41,2025-01-15
Cem,Oslo,,2025-01-15
Dora,Oslo,29,2026-02-28
`;

test("each column has its type, how many values are missing and different, the least, the greatest and the mean", async () => {
    const glint = await started({ "people.csv": PEOPLE });
    const page = await glint.preview("Columns", at("people.csv"));
    assert.deepEqual(page.rows, [
        ["name", "text", 0, 4, "Ada", "Dora", null],
        ["city", "text", 0, 2, "Oslo", "Rome", null],
        ["age", "integer", 1, 3, 29, 41, 35.3333],
        ["joined", "date", 0, 3, "2024-05-01", "2026-02-28", null],
    ]);
    assert.ok(page.texts.includes("All 4 rows are counted."));
});

test("the most frequent values are those of the column that has the fewest, until another one is chosen", async () => {
    const glint = await started({ "people.csv": PEOPLE });
    const page = await glint.preview("Columns", at("people.csv"));
    const field = "Most frequent values of";
    assert.deepEqual(choicesIn(page, field), ["name", "city", "age", "joined"]);
    assert.equal(page.fields[field], "1");
    assert.deepEqual(barsIn(page.blocks), [["Oslo", 3]]);
    await page.fill(field, "3");
    assert.deepEqual(barsIn(page.blocks), [["2025-01-15", 2]]);
    // A double click on the facts about a column does the same.
    await page.open(0);
    assert.equal(page.fields[field], "0");
    assert.ok(page.texts.includes("No value is in it more than once"));
});

test("another table can be chosen, and a view that can't be read says why", async () => {
    const glint = await started({ "shop.db": SHOP });
    const page = await glint.preview("Columns", at("shop.db"));
    assert.deepEqual(choicesIn(page, "Table"), ["settings", "customers", "orders", "totals (view)", "faulty (view)"]);
    assert.ok(page.texts.includes("All 4 rows are counted."));
    await page.fill("Table", "2");
    assert.deepEqual(page.rows[3], ["total", "REAL", 0, 5, 0.75, 1200.5, 262.7]);
    // The mean of numbers that only name something says nothing.
    assert.deepEqual(page.rows[0], ["id", "INTEGER", 0, 5, "10", "14", null]);
    await page.fill("Table", "4");
    assert.ok(page.texts.includes("The view “faulty” can't be read. There is no function “soundex”"));
    await page.fill("Table", "0");
    assert.ok(page.texts.includes("There are no rows in it."));
});

/**
 * 100,500 rows as JSON lines. A long text stands before the last ones, and these have a column that no other row has.
 */
const LONG = Array.from({ length: 100_500 }, (_, n) => {
    if (n === 100_000) return JSON.stringify({ n, text: "x".repeat(5 << 20) });
    return JSON.stringify(n < 100_000 ? { n } : { n, late: true });
}).join("\n");

test("of a long table the first 100,000 rows are counted, and all of them once the person wants that", async () => {
    const glint = await started({ "a.jsonl": LONG });
    const page = await glint.preview("Columns", at("a.jsonl"));
    assert.ok(page.texts.includes("The first 100,000 rows are counted."));
    assert.deepEqual(
        page.rows.map(([name]) => name),
        ["n"],
    );
    await page.press("Count all rows");
    assert.ok(page.texts.includes("All 100,500 rows are counted."));
    assert.deepEqual(
        [page.rows[0], page.rows[2]],
        [
            ["n", "integer", 0, 100_500, 0, 100_499, 50_249.5],
            ["late", "boolean", 100_001, 1, true, true, null],
        ],
    );
    assert.deepEqual(page.buttons, []);
});

test("counting can be stopped, and what is known by then stays and can be counted on", async () => {
    const glint = await started({ "a.jsonl": LONG });
    const page = await glint.preview("Columns", at("a.jsonl"));
    const { length } = page.progress;
    const pressed = page.press("Count all rows");
    while (page.progress.length < length + 3) await new Promise((resolve) => setTimeout(resolve, 1));
    page.stop();
    await pressed;
    assert.ok(!page.texts.some((text) => text.startsWith("All")));
    assert.deepEqual(page.buttons, ["Count all rows"]);
    await page.press("Count all rows");
    assert.ok(page.texts.includes("All 100,500 rows are counted."));
});

test("the first 100 of too many columns have their facts, and a note says so", async () => {
    const names = Array.from({ length: 120 }, (_, n) => `c${n}`);
    const fields = names.map((name) => ({ name, kind: TYPE.int32 }));
    const rowOf = (more: number) => Object.fromEntries(names.map((name, n) => [name, n + more]));
    const glint = await started({ "a.parquet": await parquet(fields, [rowOf(0), rowOf(1), rowOf(5)]) });
    const page = await glint.preview("Columns", at("a.parquet"));
    assert.deepEqual(
        page.rows,
        names.slice(0, 100).map((name, n) => [name, "int32", 0, 3, n, n + 5, n + 2]),
    );
    assert.ok(page.texts.includes("These are the first 100 of 120 columns"));
    assert.ok(page.texts.includes("All 3 rows are counted."));
});

test("where a column can't be read, some of those before it have their facts", async () => {
    const glint = await started({ "a.parquet": await wideWithFault() });
    const page = await glint.preview("Columns", at("a.parquet"));
    assert.equal(page.rows.length, 16);
    assert.ok(page.texts.includes("These are the first 16 of 40 columns"));
    assert.ok(page.texts.includes("The file is broken, or a part of it is missing"));
});

test("a file that breaks off keeps what was counted, and says why there is no more", async () => {
    const broken = SHOP.slice();
    broken.fill(0xff, 3 * 512, 4 * 512);
    const glint = await started({ "shop.db": broken });
    const page = await glint.preview("Columns", at("shop.db"));
    await page.fill("Table", "2");
    assert.ok(page.texts.includes("The file is broken, or a part of it is missing"));
    assert.deepEqual(page.buttons, []);
});
