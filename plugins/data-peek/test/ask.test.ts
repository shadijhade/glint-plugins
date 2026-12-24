// Tests the command "Ask with SQL…".

import assert from "node:assert/strict";
import { test } from "node:test";
import { SHOP } from "./databases.ts";
import { at, choicesIn, started, tablesIn } from "./pages.ts";

const ASK = "Ask with SQL…";

/** The numbers from 0 to 2499, and three words that take turns. */
const NUMBERS = `n,word\n${Array.from({ length: 2500 }, (_, n) => `${n},${["one", "two", "three"][n % 3]}`).join("\n")}\n`;

test("the first question is asked at once, and the page says what the tables and their columns are called", async () => {
    const glint = await started({ "shop.db": SHOP });
    const page = await glint.run(ASK, at("shop.db"));
    assert.equal(page.fields.question, "SELECT * FROM customers LIMIT 100");
    assert.deepEqual(page.rows[1], ["2", "Bob", "Rome"]);
    assert.match(page.texts[0], /^4 rows in 0\.\d+ s$/);
    assert.deepEqual(page.facts, {
        settings: "name, value",
        customers: "id, name, city",
        orders: "id, customer, day, total, note",
        totals: "name, total",
        faulty: "The view “faulty” can't be read. There is no function “soundex”",
    });
});

test("a question is answered with all of its rows counted, of which the first 1,000 are shown", async () => {
    const glint = await started({ "numbers.csv": NUMBERS });
    const page = await glint.run(ASK, at("numbers.csv"));
    await page.fill("question", "SELECT n, word FROM numbers WHERE n >= 100 ORDER BY n DESC");
    await page.press("Ask");
    assert.match(page.texts[0], /^2,400 rows in /);
    assert.equal(page.rows.length, 1000);
    assert.deepEqual(page.rows[0], [2499, "one"]);
});

test("a mistake shows its place, and the question stays for the person to correct it", async () => {
    const glint = await started({ "shop.db": SHOP });
    const page = await glint.run(ASK, at("shop.db"));
    const question = "SELECT name,\n\tctiy FROM customers";
    await page.fill("question", question);
    await page.press("Ask");
    assert.equal(page.fields.question, question);
    assert.deepEqual(page.texts.slice(0, 3), [
        "There is no column “ctiy”. There are id, name, city",
        "Line 2, character 2:",
        "```sql\n\tctiy FROM customers\n\t^\n```",
    ]);
    await page.fill("question", question.replace("ctiy", "city"));
    await page.press("Ask");
    assert.equal(page.rows.length, 4);
});

test("an answer is saved with all of its rows, in the format that the person chooses", async () => {
    const glint = await started({ "numbers.csv": NUMBERS });
    const page = await glint.run(ASK, at("numbers.csv"));
    await page.fill("question", "SELECT n AS number, word FROM numbers");
    await page.press("Ask");
    await page.press("Save");
    assert.ok(page.texts.includes("“numbers answer.csv” is saved"));
    assert.equal(glint.text(at("numbers answer.csv")), NUMBERS.replace("n,", "number,").replaceAll("\n", "\r\n"));
    await page.fill("Save as", "jsonl");
    await page.press("Save");
    assert.equal(glint.text(at("numbers answer.jsonl")).split("\n").length, 2501);
    // The file from before isn't lost.
    await page.press("Save");
    assert.ok(glint.paths.includes(at("numbers answer (2).jsonl")));
});

test("questions are kept for the file that they were asked about, the last one first", async () => {
    const glint = await started({ "shop.db": SHOP, "numbers.csv": NUMBERS });
    const page = await glint.run(ASK, at("shop.db"));
    const field = "Earlier questions";
    assert.deepEqual(choicesIn(page, field), []);
    for (const question of ["SELECT 1", "SELECT count(*)\n  FROM orders", "SELECT 1", "SELECT nothing"]) {
        await page.fill("question", question);
        await page.press("Ask");
    }
    // One with a mistake in it isn't kept.
    assert.deepEqual(choicesIn(page, field), ["SELECT 1", "SELECT count(*) FROM orders"]);

    const again = await glint.run(ASK, at("shop.db"));
    await again.fill(field, "SELECT count(*)\n  FROM orders");
    assert.equal(again.fields.question, "SELECT count(*)\n  FROM orders");
    assert.deepEqual(again.rows, [[5]]);
    assert.deepEqual(choicesIn(await glint.run(ASK, at("numbers.csv")), field), []);
});

test("a very long question is answered, but not kept", async () => {
    const glint = await started({ "numbers.csv": NUMBERS });
    const page = await glint.run(ASK, at("numbers.csv"));
    await page.fill("question", `SELECT count(*) FROM numbers WHERE n IN (${[...Array(1000).keys()].join(", ")})`);
    await page.press("Ask");
    assert.deepEqual(page.rows, [[1000]]);
    assert.deepEqual(choicesIn(page, "Earlier questions"), []);
});

test("several files answer one question, by their own names where two have a table that is called the same", async () => {
    const glint = await started({
        "shop.db": SHOP,
        "old shop.db": SHOP,
        "2026 days.csv": "day,weather\n2026-10-01,rain\n2026-10-03,sun\n",
        "broken.db": "nothing",
    });
    const paths = ["shop.db", "old shop.db", "2026 days.csv", "broken.db"].map(at);
    const page = await glint.run(ASK, ...paths);
    assert.deepEqual(tablesIn(page)["File,What to know"], [["broken.db", "This is no SQLite database"]]);
    assert.equal(page.fields.question, "SELECT * FROM shop.customers LIMIT 100");
    assert.equal(page.facts['"2026_days"'], "day, weather");
    assert.equal(page.facts["old_shop.orders"], "id, customer, day, total, note");
    await page.fill(
        "question",
        'SELECT weather, count(*) FROM shop.orders JOIN "2026_days" USING (day) GROUP BY weather ORDER BY 1',
    );
    await page.press("Ask");
    assert.deepEqual(page.rows, [
        ["rain", 1],
        ["sun", 2],
    ]);
});

test("a question that takes long can be stopped, and another one asked", async () => {
    const glint = await started({ "numbers.csv": NUMBERS });
    const page = await glint.run(ASK, at("numbers.csv"));
    await page.fill("question", "SELECT count(*) FROM numbers a, numbers b, numbers c WHERE a.n + b.n = c.n * 2");
    const pressed = page.press("Ask");
    const { length } = page.progress;
    while (page.progress.length < length + 2) await new Promise((resolve) => setTimeout(resolve, 1));
    page.stop();
    await pressed;
    assert.equal(page.rows.length, 0);
    await page.fill("question", "SELECT max(n) FROM numbers");
    await page.press("Ask");
    assert.deepEqual(page.rows, [[2499]]);
});

test("files of which none can be read say what is wrong with the first one", async () => {
    const glint = await started({ "a.db": "nothing", "b.db": "" });
    await assert.rejects(glint.run(ASK, at("a.db"), at("b.db")), { message: "This is no SQLite database" });
});
