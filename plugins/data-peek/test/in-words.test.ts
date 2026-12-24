// Tests what an agent has on “Ask with SQL…” to answer a question in the person's own words, and what becomes of it.

import assert from "node:assert/strict";
import { test } from "node:test";
import { type FileData, startGlint } from "glint/test";
import plugin from "../main.ts";
import manifest from "../plugin.json" with { type: "json" };
import { SHOP } from "./databases.ts";
import { at, choicesIn } from "./pages.ts";

const [WORDS, ASK] = ["words", "Ask Claude Code"];

/** An agent that does what this says. */
type Does = (call: (tool: string, input?: object) => Promise<{ text: string }>, wish: string) => Promise<string>;

/** Opens the page on these files, with an agent that does this. */
async function open(files: Record<string, FileData>, does: Does) {
    const claude = {
        name: "Claude Code",
        async *does(wish: string, { call }: any) {
            return await does(call, wish);
        },
    };
    const paths = Object.keys(files).map(at);
    const glint = await startGlint({
        plugin,
        manifest,
        files: Object.fromEntries(Object.entries(files).map(([name, data]) => [at(name), { data }])),
        agents: { claude, other: { ...claude, name: "Another" } },
    });
    return { glint, page: await glint.run("Ask with SQL…", ...paths) };
}

test("an agent looks at the tables, tries a question, and the one that it finds is answered on the page", async () => {
    const told: string[] = [];
    const { glint, page } = await open({ "shop.db": SHOP }, async (call) => {
        for (const [tool, input] of [
            ["look"],
            ["query", { sql: "SELECT name, city FROM customers WHERE city <> 'Rome'" }],
            ["answer", { sql: "SELECT count(*) AS orders FROM orders" }],
        ] as const) {
            told.push((await call(tool, input)).text);
        }
        return "There are **5** orders.";
    });
    await page.fill(WORDS, "How many orders are there?");
    await page.press(ASK);
    assert.match(
        told[0],
        /^customers( \(4 rows\))?:\nid INTEGER, name TEXT, city TEXT\n1, "Ada", "Oslo"\n2, "Bob", "Rome"$/m,
    );
    assert.match(told[0], /^faulty: The view “faulty” can't be read\. There is no function “soundex”$/m);
    assert.match(
        told[0],
        /\n\nToday is \d{4}-\d\d-\d\d\. This stands on the page:\nSELECT \* FROM customers LIMIT 100$/,
    );
    assert.match(told[1], /^name, city\n"Ada", "Oslo"/);
    assert.equal(told[2], "The person sees it now, with 1 rows");
    assert.equal(glint.agents.asked[0].wish, "How many orders are there?");
    assert.equal(page.fields.question, "SELECT count(*) AS orders FROM orders");
    assert.ok(page.texts.includes("There are **5** orders."));
    assert.deepEqual(page.rows, [[5]]);
    assert.deepEqual(choicesIn(page, "Earlier questions"), ["SELECT count(*) AS orders FROM orders"]);
    // What the person asks in SQL then is another matter.
    await page.fill("question", "SELECT 1");
    await page.press("Ask");
    assert.ok(!page.texts.includes("There are **5** orders."));
    assert.equal(glint.agents.asked.length, 1);
});

test("what is wrong is told to the agent with its place, and the page stays as it was", async () => {
    const told: string[] = [];
    const { page } = await open({ "shop.db": SHOP }, async (call) => {
        for (const sql of ["SELECT nam FROM customers", "SELEC 1", "SELECT abs('x', 2)"]) {
            told.push((await call("query", { sql })).text, (await call("answer", { sql })).text);
        }
        told.push((await call("query", { sql: "SELECT * FROM customers WHERE id > 100" })).text);
        return "It isn't there.";
    });
    await page.fill("question", "SELECT name FROM customers");
    await page.press("Ask");
    await page.fill(WORDS, "What is it?");
    await page.press(ASK);
    assert.equal(told[0], "There is no column “nam”. There are id, name, city (character 8)");
    for (const n of [0, 2, 4]) assert.equal(told[n], told[n + 1]);
    assert.equal(told[6], "There are no such rows");
    assert.equal(page.fields.question, "SELECT name FROM customers");
    assert.equal(page.rows.length, 4);
    assert.ok(page.texts.includes("It isn't there."));
});

test("Enter asks what is new, and a question to the same agent goes on from the one before", async () => {
    let isBroken = true;
    const { glint, page } = await open({ "shop.db": SHOP }, async (call, wish) => {
        if (isBroken) throw new Error("There is no way to it");
        if (wish === "Which?") await call("answer", { sql: "SELECT 2" });
        return "";
    });
    const asked = () => glint.agents.asked.map(({ agent, wish, goesOn }) => [agent, wish, goesOn !== undefined]);
    await page.fill(WORDS, "Who?");
    await assert.rejects(page.press("Ask"), /There is no way to it/);
    // It has no answer yet, so it is asked again.
    isBroken = false;
    glint.agents.asked.length = 0;
    await page.press("Ask");
    assert.deepEqual(asked(), [["claude", "Who?", false]]);
    // Nothing is new, so it is the SQL that is asked once more.
    await page.press("Ask");
    assert.equal(asked().length, 1);
    // Both are new, and SQL costs nothing.
    await page.fill(WORDS, "Which?");
    await page.fill("question", "SELECT 1");
    await page.press("Ask");
    assert.deepEqual([asked().length, page.rows], [1, [[1]]]);
    await page.press("Ask");
    assert.deepEqual([asked().at(-1), page.rows], [["claude", "Which?", true], [[2]]]);
    await page.press("Another");
    assert.deepEqual(asked().at(-1), ["other", "Which?", false]);
});

test("an agent sees the SQL as the person has left it, and only a part of what is large", async () => {
    const told: string[] = [];
    const long = "x".repeat(5000);
    const wide = `${Array.from({ length: 900 }, (_, n) => `a_long_name_${n}`).join()}\n${Array(900).fill(1).join()}\n`;
    const many = `n,text\n${Array.from({ length: 300 }, (_, n) => `${n},${long}`).join("\n")}\n`;
    const { page } = await open({ "wide.csv": wide, "many.csv": many }, async (call) => {
        for (const [tool, input] of [
            ["look"],
            ["look", { tables: ["MANY"] }],
            ["look", { tables: ["none"] }],
            ["query", { sql: "SELECT * FROM many" }],
        ] as const) {
            told.push((await call(tool, input)).text);
        }
        return "";
    });
    await page.fill("question", "SELECT text FROM");
    await page.fill(WORDS, "What is missing here?");
    await page.press(ASK);
    const [all, one, none, rows] = told;
    assert.ok(all.length < 12_000 && all.includes("wide:\n") && all.includes("many:\n"), String(all.length));
    assert.match(
        one,
        /^many:\nn \w+, text \w+\n0, "x{200}…"\n1, "x{200}…"\n\nToday is .+ This stands on the page:\nSELECT text FROM$/,
    );
    assert.match(none, /^There is no such table\n\n/);
    assert.equal(rows.split("\n").length, 52);
    assert.match(rows, /\n… and more rows$/);
});

test("without an agent on the PC, the page has nothing of that", async () => {
    const files = { [at("days.csv")]: { data: "day\n1\n" } };
    const glint = await startGlint({ plugin, manifest, files });
    const page = await glint.run("Ask with SQL…", at("days.csv"));
    assert.deepEqual(Object.keys(page.fields), ["question", "format"]);
    assert.deepEqual(page.buttons, ["Save", "Ask"]);
});
