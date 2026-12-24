// Tests how a question gets to the tables and views of files, how it is stopped, and where the answers aren't SQLite's.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Table } from "../data/table.ts";
import { type Asked, answerTo, tableFrom } from "../sql/ask.ts";
import { Mistake } from "../sql/mistake.ts";
import { answer, SHOP, tableOf } from "./shop.ts";

const shop: Asked = { name: "shop", tables: SHOP, views: [] };
const nothing = async () => {};

async function rowsOf({ rows }: Pick<ReturnType<typeof answerTo>, "rows">): Promise<unknown[][]> {
    const all: unknown[][] = [];
    for await (const piece of rows()) all.push(...piece);
    return all;
}

test("several files answer one question, and their names tell tables of the same name apart", async () => {
    const more = { name: "more", tables: [tableOf("cities", ["id INTEGER"], [[7n]])], views: [] };
    const ask = (question: string) => answerTo(question, [shop, more], nothing);
    assert.deepEqual(await rowsOf(ask("SELECT a.id, b.id FROM shop.cities a, More.cities b WHERE a.id = 2")), [
        [2n, 7n],
    ]);
    assert.deepEqual(await rowsOf(ask("SELECT count(*) FROM orders")), [[5n]]);
    assert.throws(() => ask("SELECT * FROM cities"), {
        message: "More than one file has “cities”. Say which one is meant, as in shop.cities",
        at: 14,
    });
});

test("a view answers its own question, also from other views", async () => {
    const views = [
        { name: "large", question: "SELECT id, total FROM orders WHERE total > 10" },
        { name: "sums", question: "SELECT sum(total) FROM large", columns: ["all"] },
        { name: "broken", question: "SELECT x FROM orders" },
        { name: "itself", question: "SELECT * FROM itself" },
    ];
    const file = { ...shop, views };
    assert.deepEqual(await rowsOf(answerTo('SELECT "all" FROM sums', [file], nothing)), [[120.5]]);
    const large = tableFrom(views[0], file, nothing);
    assert.deepEqual(
        large.columns.map(({ name, type }) => `${name} ${type}`),
        ["id INTEGER", "total REAL"],
    );
    assert.deepEqual(await rowsOf({ rows: () => large.rows([1]) }), [[20.5], [100]]);
    assert.throws(() => answerTo("SELECT * FROM broken", [file], nothing), {
        message: "The view “broken” can't be read. There is no column “x”. There are id, customer, day, total, note",
    });
    assert.throws(() => answerTo("SELECT * FROM itself", [file], nothing), /The view “itself” can't be read/);
});

test("a question reads only the columns that it needs, and no row behind its LIMIT", async () => {
    const asked: number[][] = [];
    let read = 0;
    const [cities] = SHOP;
    const watched: Table = {
        ...cities,
        rows(columns) {
            asked.push([...columns]);
            return cities.rows(columns);
        },
    };
    const ask = (question: string) =>
        rowsOf(
            answerTo(question, [{ name: "shop", tables: [watched], views: [] }], async (rows) => {
                read += rows;
            }),
        );
    await ask("SELECT name FROM (SELECT * FROM cities) WHERE people > 5");
    await ask("SELECT count(*) FROM cities");
    assert.deepEqual(
        asked.map((columns) => columns.toSorted()),
        [[1, 3], []],
    );
    read = 0;
    assert.deepEqual(await ask("SELECT id FROM cities LIMIT 2"), [[1n], [2n]]);
    assert.equal(read, 2);
});

test("a question can be stopped while it reads, and while it only works", async () => {
    const stopAfter = (times: number) => async () => {
        times -= 1;
        if (times < 0) throw new Error("Stopped");
    };
    const stopped = { message: "Stopped" };
    await assert.rejects(rowsOf(answerTo("SELECT count(*) FROM orders", [shop], stopAfter(1))), stopped);
    const endless = "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n) SELECT count(*) FROM n";
    await assert.rejects(rowsOf(answerTo(endless, [shop], stopAfter(100))), stopped);
    const product = `SELECT count(*) FROM ${Array(12).fill("orders").join(", ")}`;
    await assert.rejects(rowsOf(answerTo(product, [shop], stopAfter(100))), stopped);
});

test("a question that would fill the memory says so in time", async () => {
    const text = "x".repeat(1 << 20);
    const large: Table = {
        ...tableOf("texts", ["text"], []),
        async *rows() {
            for (let row = 0; row < 1000; row += 1) yield [[`${row}${text}`]];
        },
    };
    const files = [{ name: "large", tables: [large], views: [] }];
    const message = "There isn't enough memory for so much at once. Ask with SQL for fewer rows or columns";
    for (const question of [
        "SELECT text FROM texts ORDER BY text",
        "SELECT DISTINCT text FROM texts",
        "SELECT text, count(*) FROM texts GROUP BY text",
        "SELECT group_concat(text) FROM texts",
    ]) {
        await assert.rejects(rowsOf(answerTo(question, files, nothing)), { message }, question);
    }
    // Only the first few are kept for a LIMIT.
    const [[first]] = await rowsOf(
        answerTo("SELECT substr(text, 1, 3) FROM texts ORDER BY text DESC LIMIT 1", files, nothing),
    );
    assert.equal(first, "9xx");
});

test("all letters have a small and a large form, and sums of whole numbers stay exact", async () => {
    const { rows } = await answer(
        "SELECT lower('ÄÖ'), upper('straße é'), 'Ärger' LIKE 'ä%', 9223372036854775807 AS most",
    );
    assert.deepEqual(rows, [["äö", "STRASSE É", 1n, 9223372036854775807n]]);
    assert.deepEqual((await answer("SELECT sum(column1) FROM (VALUES (9223372036854775807), (2))")).rows, [
        [9223372036854775809n],
    ]);
});

test("a whole number that is longer than those of SQL is found by all of its digits", async () => {
    // Parcels have such numbers. These two are the same real number, which keeps only 16 digits.
    const [small, large] = ["9400111899223197428490", "9400111899223197428491"];
    const rows = [
        [BigInt(small), "small"],
        [BigInt(large), "large"],
    ];
    const parcels = { ...tableOf("parcels", ["number INTEGER", "size TEXT"], rows), hasSqlNumbers: false };
    const sent = tableOf("sent", ["number TEXT"], [[large]]);
    for (const [condition, size] of [
        [`number = ${small}`, "small"],
        [`number = '${large}'`, "large"],
        [`number <> ${small}`, "large"],
        [`number > ${small}`, "large"],
        [`number BETWEEN ${large} AND ${large}`, "large"],
        [`number IN (5, ${large})`, "large"],
        [`number IN ('${small}')`, "small"],
        [`number IN (SELECT number FROM sent)`, "large"],
        [`CASE number WHEN ${large} THEN 1 END`, "large"],
        [`number = (SELECT max(number) FROM parcels)`, "large"],
        [`nullif(number, ${small})`, "large"],
        [`number - ${small} = 1`, "large"],
        [`(SELECT number FROM sent) = parcels.number`, "large"],
    ]) {
        const answered = await answer(`SELECT size FROM parcels WHERE ${condition}`, [parcels, sent]);
        assert.deepEqual(answered.rows, [[size]], condition);
    }
    for (const joined of ["sent", `(SELECT ${large} AS number)`]) {
        const answered = await answer(`SELECT size FROM ${joined} JOIN parcels USING (number)`, [parcels, sent]);
        assert.deepEqual(answered.rows, [["large"]], joined);
    }
    // Where it divides, it is a real number, as in SQLite.
    const shown = await answer(`SELECT ${small}, 5 / 100000000000000000000 FROM parcels LIMIT 1`, [parcels]);
    assert.deepEqual(shown.rows, [[BigInt(small), 5e-20]]);
});

test("a whole number that is longer than those of SQL is a real one in a database", async () => {
    // A column for whole numbers keeps it as a real one, too, and one for texts has it with all of its digits.
    const long = "9400111899223197428490";
    const parcels = tableOf("parcels", ["number INTEGER", "code TEXT"], [[Number(long), long]]);
    for (const [condition, count] of [
        [`number = ${long}`, 1n],
        [`number = '${long}'`, 1n],
        [`number IN (${long})`, 1n],
        [`number = code`, 1n],
        [`code = '${long}'`, 1n],
        [`code = ${long}`, 0n],
        [`code = '9.4001118992232e+21'`, 0n],
        [`${long} = '9.4001118992232e+21'`, 0n],
        [`CAST(${long} AS TEXT) = '9.4001118992232e+21'`, 1n],
    ] as const) {
        const { rows } = await answer(`SELECT count(*) FROM parcels WHERE ${condition}`, [parcels]);
        assert.deepEqual(rows, [[count]], condition);
    }
});

test("median gives the number in the middle", async () => {
    assert.deepEqual((await answer("SELECT median(total), median(id), median(note) FROM orders WHERE id < 13")).rows, [
        [20.5, 11, 0],
    ]);
    assert.deepEqual((await answer("SELECT median(id) FROM cities")).rows, [[2.5]]);
});

test("columns whose names differ only in their capitals are both there", async () => {
    const tables = [tableOf("t", ["name TEXT", "Name TEXT", "NAME TEXT"], [["a", "b", "c"]])];
    assert.deepEqual((await answer("SELECT Name, NAME, name, nAme FROM t", tables)).rows, [["b", "c", "a", "a"]]);
    await assert.rejects(answer("SELECT x FROM t", tables), Mistake);
});
