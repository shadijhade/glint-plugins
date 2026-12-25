// Tests the command "Convert…".

import assert from "node:assert/strict";
import { test } from "node:test";
import { NOTES, SHOP } from "./databases.ts";
import { at, started, tablesIn } from "./pages.ts";

const CONVERT = "Convert…";

const PRICES = "id;price\n1;2,5\n2;10\n";

test("a file with one table becomes a file beside it, and the page closes", async () => {
    const glint = await started({ "prices.csv": PRICES });
    const page = await glint.run(CONVERT, at("prices.csv"));
    assert.ok(page.texts.includes("The new file goes beside the old one."));
    // Nobody needs a CSV file of a CSV file.
    assert.equal(page.fields.format, "json");
    await page.press("Convert");
    assert.equal(glint.text(at("prices.json")), '[\n{"id":1,"price":2.5},\n{"id":2,"price":10}\n]\n');
    assert.deepEqual([page.isOpen, page.notices], [false, ["The file is made"]]);
});

test("all tables of a database go into a folder of its name, and views only if the person ticks them", async () => {
    const glint = await started({ "shop.db": SHOP });
    const page = await glint.run(CONVERT, at("shop.db"));
    assert.deepEqual(page.rows, [
        ["settings", 0],
        ["customers", 4],
        ["orders", 5],
        ["totals", null],
        ["faulty", null],
    ]);
    assert.ok(page.texts.some((text) => text.startsWith("The tables of a file go into a new folder beside it")));
    await page.press("Convert");
    assert.deepEqual(glint.paths.filter((path) => path.startsWith(at("shop\\"))).sort(), [
        at("shop\\customers.csv"),
        at("shop\\orders.csv"),
        at("shop\\settings.csv"),
    ]);
    assert.equal(glint.text(at("shop\\settings.csv")), "name,value\r\n");
    assert.equal(glint.text(at("shop\\orders.csv")).split("\r\n")[1], "10,1,2026-10-01,1200.5,");
    assert.deepEqual(page.notices, ["3 files are made"]);
});

test("one of several tables has the names of the file and the table, without what Windows doesn't allow", async () => {
    const glint = await started({ "notes.db": NOTES });
    const page = await glint.run(CONVERT, at("notes.db"));
    await page.press("Convert");
    assert.equal(glint.text(at("notes to do_ now.csv")), "id,text\r\n1,Write\r\n2,Read\r\n");
});

test("a table that can't be read is named with the reason, and the others are made", async () => {
    const glint = await started({ "shop.db": SHOP });
    const page = await glint.run(CONVERT, at("shop.db"));
    await page.tick(0, 1, 2, 3, 4);
    await page.press("Convert");
    assert.ok(page.isOpen);
    assert.ok(page.texts.includes("4 of 5 files are made"));
    assert.deepEqual(tablesIn(page)["Table,What is wrong"], [
        ["faulty", "The view “faulty” can't be read. There is no function “soundex”"],
    ]);
    assert.equal(glint.text(at("shop\\totals.csv")), "name,total\r\nAda,1205.75\r\nBob,100.0\r\nCem,7.0\r\n");
});

test("several files are converted at once, and one that can't be read is named", async () => {
    const glint = await started({ "prices.csv": PRICES, "days.csv": "day\n2026-10-01\n", "bad.db": "nothing" });
    const page = await glint.run(CONVERT, at("prices.csv"), at("days.csv"), at("bad.db"));
    const shown = (file: string) => ({ file, isFolder: false, path: at(file) });
    assert.deepEqual(tablesIn(page), {
        "File,What to know": [["bad.db", "This is no SQLite database"]],
        "Table,File,Rows": [
            ["prices", shown("prices.csv"), 2],
            ["days", shown("days.csv"), 1],
        ],
    });
    assert.ok(page.texts.includes("The new files go beside the old ones."));
    await page.press("Convert");
    assert.equal(glint.text(at("days.json")), '[\n{"day":"2026-10-01"}\n]\n');
    assert.ok(glint.paths.includes(at("prices.json")));
});

test("nothing is written over", async () => {
    const glint = await started({ "prices.csv": PRICES, "prices.json": "mine" });
    await (await glint.run(CONVERT, at("prices.csv"))).press("Convert");
    assert.equal(glint.text(at("prices.json")), "mine");
    assert.ok(glint.text(at("prices (2).json")).startsWith("["));
});

test("CSV for Excel has the separators of the person's region, and the mark that says how its letters are kept", async () => {
    const glint = await started({ "notes.db": NOTES, "prices.csv": PRICES }, { region: "de-DE", decimal: "," });
    const page = await glint.run(CONVERT, at("notes.db"));
    await page.fill("format", "excel");
    await page.press("Convert");
    const bytes = glint.bytes(at("notes to do_ now.csv"));
    assert.equal(new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes), "\ufeffid;text\r\n1;Write\r\n2;Read\r\n");
});

test("the format that was chosen last is there the next time", async () => {
    const glint = await started({ "notes.db": NOTES, "prices.csv": PRICES });
    const page = await glint.run(CONVERT, at("notes.db"));
    await page.fill("format", "tsv");
    assert.equal((await glint.run(CONVERT, at("prices.csv"))).fields.format, "tsv");
    assert.equal((await glint.run("Ask with SQL…", at("prices.csv"))).fields.format, "tsv");
});

test("converting can be stopped: finished files stay, and the unfinished one isn't there", async () => {
    const glint = await started({ "days.csv": "day\n2026-10-01\n", "long.csv": "n,part\n1,2\n" });
    const page = await glint.run(CONVERT, at("days.csv"), at("long.csv"));
    page.stop(({ text }) => text === "long");
    await page.press("Convert");
    assert.deepEqual(glint.paths.sort(), [at("days.csv"), at("days.json"), at("long.csv")]);
    assert.ok(page.isOpen);
    assert.ok(page.texts.includes("1 of 2 files are made"));
});
