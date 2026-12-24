// Tests what questions give. All answers are those of SQLite 3.50.4 for the same tables, by the module `sqlite3` of
// Python 3.13.

import assert from "node:assert/strict";
import { test } from "node:test";
import { inPieces, type Table } from "../data/table.ts";
import type { Plain } from "../data/values.ts";
import { answer, SHOP, tableOf } from "./shop.ts";

/** Asks the shop, and compares the rows in their order. */
async function same(question: string, expected: Plain[][]): Promise<void> {
    assert.deepEqual((await answer(question)).rows, expected, question);
}

test("columns have the names that the question gives them, or their own", async () => {
    const { columns } = await answer(
        'SELECT id, o.total AS "all of it", total * 2 twice, count(*), 1 + 1 FROM orders o',
    );
    assert.deepEqual(columns, ["id", "all of it", "twice", "count(*)", "1 + 1"]);
    assert.deepEqual((await answer("SELECT c.*, total FROM customers c JOIN orders o ON c.id = customer")).columns, [
        "id",
        "name",
        "city",
        "total",
    ]);
    await same("SELECT 1, 'a', NULL", [[1n, "a", null]]);
    await same('SELECT [name], `people`, "cities".id FROM Cities WHERE ID = 2 -- the end', [["Rome", 2748109n, 2n]]);
    await same("/* all */ SELECT NAME FROM cities WHERE id < 3;", [["Oslo"], ["Rome"]]);
});

test("VALUES is a table that stands in the question", async () => {
    await same("VALUES (1, 'a'), (2, 'b')", [
        [1n, "a"],
        [2n, "b"],
    ]);
    assert.deepEqual((await answer("VALUES (1, 'a')")).columns, ["column1", "column2"]);
    await same("SELECT name FROM customers WHERE id IN (VALUES (4), (2))", [["Bob"], ["Dora"]]);
    await same(
        "WITH ids(id, note) AS (VALUES (3, 'x'), (9, 'y')) SELECT note, name FROM ids LEFT JOIN customers USING (id)",
        [
            ["x", "Cem"],
            ["y", null],
        ],
    );
    await same("SELECT 0 UNION ALL VALUES (1), (2) UNION ALL SELECT 3", [[0n], [1n], [2n], [3n]]);
    await same(
        "SELECT name, (SELECT group_concat(v) FROM (SELECT c.id AS v UNION ALL VALUES (city), (2))) FROM customers c",
        [
            ["Ada", "1,1,2"],
            ["Bob", "2,1,2"],
            ["Cem", "3,2,2"],
            ["Dora", "4,2"],
        ],
    );
});

test("WHERE takes the rows for which it is true, and not those for which nobody knows it", async () => {
    await same("SELECT name FROM cities WHERE people > 500000", [["Oslo"], ["Rome"]]);
    await same("SELECT name FROM cities WHERE NOT people > 500000", [["Bern"]]);
    await same("SELECT id FROM orders WHERE note IS NULL OR note = ''", [[10n], [12n], [14n]]);
    // A column of numbers makes numbers of the texts that it is compared with.
    await same("SELECT name FROM cities WHERE id = '2'", [["Rome"]]);
    await same("SELECT id FROM orders WHERE day BETWEEN '2026-10-02' AND '2026-11-01'", [[11n], [12n], [13n]]);
    await same("SELECT rowid, id FROM orders WHERE rowid > 3", [
        [4n, 13n],
        [5n, 14n],
    ]);
});

test("rows are sorted by names, places and expressions, with nothing first", async () => {
    await same("SELECT total FROM orders ORDER BY total", [[null], [5.25], [7.5], [20.5], [100]]);
    await same("SELECT total FROM orders ORDER BY total DESC NULLS FIRST", [[null], [100], [20.5], [7.5], [5.25]]);
    await same("SELECT total FROM orders ORDER BY total NULLS LAST", [[5.25], [7.5], [20.5], [100], [null]]);
    await same("SELECT day, id FROM orders ORDER BY 1 DESC, 2 DESC", [
        ["2026-11-02", 14n],
        ["2026-11-01", 13n],
        ["2026-10-03", 12n],
        ["2026-10-03", 11n],
        ["2026-10-01", 10n],
    ]);
    await same("SELECT name, length(name) AS size FROM cities ORDER BY size DESC, name", [
        ["Atlantis", 8n],
        ["Bern", 4n],
        ["Oslo", 4n],
        ["Rome", 4n],
    ]);
    await same("SELECT name FROM cities ORDER BY people / 1000000, name DESC", [
        ["Atlantis"],
        ["Oslo"],
        ["Bern"],
        ["Rome"],
    ]);
    await same("SELECT name FROM cities ORDER BY country COLLATE NOCASE LIMIT 2 OFFSET 1", [["Bern"], ["Rome"]]);
    await same("SELECT id FROM orders ORDER BY id LIMIT 1, 2", [[11n], [12n]]);
    await same("SELECT id FROM orders ORDER BY id LIMIT -1 OFFSET 3", [[13n], [14n]]);
    await same("SELECT id FROM orders LIMIT 0", []);
});

test("DISTINCT leaves out rows that have come before, and takes nothing for equal to nothing", async () => {
    await same("SELECT DISTINCT day FROM orders", [["2026-10-01"], ["2026-10-03"], ["2026-11-01"], ["2026-11-02"]]);
    await same("SELECT DISTINCT note IS NULL, customer FROM orders ORDER BY 1, 2", [
        [0n, 1n],
        [0n, 2n],
        [0n, 3n],
        [1n, 1n],
        [1n, 9n],
    ]);
    await same("SELECT count(DISTINCT customer), count(DISTINCT note), count(note) FROM orders", [[4n, 3n, 3n]]);
});

test("tables are joined by what is equal, and by any other condition", async () => {
    await same("SELECT o.id, c.name FROM orders o JOIN customers c ON c.id = o.customer", [
        [10n, "Ada"],
        [11n, "Ada"],
        [12n, "Bob"],
        [13n, "Cem"],
    ]);
    await same("SELECT o.id, c.name FROM orders o LEFT JOIN customers c ON c.id = o.customer AND c.name <> 'Bob'", [
        [10n, "Ada"],
        [11n, "Ada"],
        [12n, null],
        [13n, "Cem"],
        [14n, null],
    ]);
    await same("SELECT o.id, c.name FROM orders o LEFT JOIN customers c ON c.id = o.customer WHERE c.name IS NULL", [
        [14n, null],
    ]);
    await same("SELECT c.name, o.id FROM orders o RIGHT JOIN customers c ON c.id = o.customer ORDER BY 1, 2", [
        ["Ada", 10n],
        ["Ada", 11n],
        ["Bob", 12n],
        ["Cem", 13n],
        ["Dora", null],
    ]);
    await same("SELECT c.name, o.id FROM orders o FULL JOIN customers c ON c.id = o.customer ORDER BY 1, 2", [
        [null, 14n],
        ["Ada", 10n],
        ["Ada", 11n],
        ["Bob", 12n],
        ["Cem", 13n],
        ["Dora", null],
    ]);
    await same("SELECT a.name, b.name FROM customers a, customers b WHERE a.city = b.city AND a.id < b.id", [
        ["Ada", "Bob"],
    ]);
    await same("SELECT count(*) FROM cities CROSS JOIN customers", [[16n]]);
    await same("SELECT a.id, b.id FROM cities a JOIN cities b ON a.people > b.people ORDER BY 1, 2", [
        [1n, 3n],
        [2n, 1n],
        [2n, 3n],
    ]);
    await same(
        "SELECT o.id, c.name, t.name FROM orders o JOIN customers c ON c.id = o.customer LEFT JOIN cities t ON t.id = c.city",
        [
            [10n, "Ada", "Oslo"],
            [11n, "Ada", "Oslo"],
            [12n, "Bob", "Oslo"],
            [13n, "Cem", "Rome"],
        ],
    );
    await same("SELECT id, cities.name, customers.name FROM cities JOIN customers USING (id)", [
        [1n, "Oslo", "Ada"],
        [2n, "Rome", "Bob"],
        [3n, "Bern", "Cem"],
        [4n, "Atlantis", "Dora"],
    ]);
    await same("SELECT * FROM customers NATURAL JOIN (SELECT 1 AS id, 'Ada' AS name)", [[1n, "Ada", 1n]]);
});

test("COLLATE goes for all of the expression that it stands in, wherever values are compared", async () => {
    await same("SELECT id FROM customers WHERE 'the ' || name COLLATE NOCASE = 'THE ADA'", [[1n]]);
    await same("SELECT id FROM customers WHERE coalesce(name COLLATE NOCASE, '') IN ('ADA', 'bob')", [[1n], [2n]]);
    await same("SELECT id FROM customers WHERE name IN (SELECT 'ada' COLLATE NOCASE)", [[1n]]);
    await same("SELECT id FROM customers WHERE (SELECT name COLLATE NOCASE) = 'ADA'", []);
    await same(
        "WITH w(word) AS (VALUES ('b'), ('A'), ('B'), ('a')) SELECT word FROM w ORDER BY word || '' COLLATE NOCASE, word",
        [["A"], ["a"], ["B"], ["b"]],
    );
    await same(
        "WITH w(word) AS (VALUES ('b'), ('A'), ('B'), ('a')) SELECT count(DISTINCT word), count(DISTINCT word COLLATE NOCASE) FROM w",
        [[4n, 2n]],
    );
    await same(
        "WITH w(word) AS (VALUES ('b'), ('A'), ('B')) SELECT count(*) FROM w GROUP BY word || '' COLLATE NOCASE ORDER BY 1",
        [[1n], [2n]],
    );
    await same(
        "WITH w(word) AS (VALUES ('b'), ('A'), ('B')) SELECT count(*) FROM (SELECT 'a' UNION SELECT word COLLATE NOCASE FROM w)",
        [[2n]],
    );
});

test("rows are put together by their values, and counted, summed and listed", async () => {
    await same("SELECT customer, count(*), sum(total) FROM orders GROUP BY customer ORDER BY customer", [
        [1n, 2n, 25.75],
        [2n, 1n, 100],
        [3n, 1n, null],
        [9n, 1n, 7.5],
    ]);
    await same(
        "SELECT count(*), count(total), sum(total), total(total), avg(total), min(total), max(day) FROM orders",
        [[5n, 4n, 133.25, 133.25, 33.3125, 5.25, "2026-11-02"]],
    );
    await same("SELECT count(*), sum(total), total(total), max(total), group_concat(note) FROM orders WHERE id > 99", [
        [0n, null, 0, null, null],
    ]);
    await same("SELECT count(*) FROM orders WHERE id > 99 GROUP BY customer", []);
    await same("SELECT substr(day, 1, 7) AS month, count(*) FROM orders GROUP BY month ORDER BY 2 DESC", [
        ["2026-10", 3n],
        ["2026-11", 2n],
    ]);
    await same("SELECT day, group_concat(id, ' + ') FROM orders GROUP BY 1 ORDER BY 1", [
        ["2026-10-01", "10"],
        ["2026-10-03", "11 + 12"],
        ["2026-11-01", "13"],
        ["2026-11-02", "14"],
    ]);
    await same("SELECT group_concat(name, ', ' ORDER BY name DESC) FROM customers", [["Dora, Cem, Bob, Ada"]]);
    await same("SELECT count(DISTINCT day), group_concat(DISTINCT day ORDER BY id DESC) FROM orders", [
        [4n, "2026-11-02,2026-11-01,2026-10-03,2026-10-01"],
    ]);
    await same("SELECT count(*) FILTER (WHERE total > 10), sum(id) FILTER (WHERE id > 99) FROM orders", [[2n, null]]);
    await same("SELECT day, count(*) AS many FROM orders GROUP BY day HAVING many > 1", [["2026-10-03", 2n]]);
    await same("SELECT sum(id), typeof(sum(id)), typeof(sum(total)), typeof(avg(id)) FROM orders", [
        [60n, "integer", "real", "real"],
    ]);
    await same("SELECT city, count(*) FROM customers GROUP BY city ORDER BY count(*) DESC, city", [
        [1n, 2n],
        [null, 1n],
        [2n, 1n],
    ]);
});

test("infinite numbers that take each other away have no sum, no mean and no middle", async () => {
    await same(
        "SELECT sum(column1), total(column1), avg(column1), CAST(sum(column1) AS INTEGER) FROM (VALUES (9e999), (-9e999))",
        [[null, null, null, null]],
    );
    // SQLite has no median() in Python's module.
    await same("SELECT median(column1) FROM (VALUES (9e999), (-9e999))", [[null]]);
    await same("SELECT sum(column1), avg(column1) FROM (VALUES (9e999), (1))", [[Infinity, Infinity]]);
});

test("a column beside min or max comes from the row that has the least or the greatest value", async () => {
    await same("SELECT day, max(total), id FROM orders", [["2026-10-03", 100, 12n]]);
    await same("SELECT customer, min(total), id FROM orders WHERE total IS NOT NULL GROUP BY customer ORDER BY 1", [
        [1n, 5.25, 11n],
        [2n, 100, 12n],
        [9n, 7.5, 14n],
    ]);
    // Where there are several, it is the last one, and those in HAVING come behind those in ORDER BY.
    await same("SELECT id, min(total), max(total) FROM orders", [[12n, 5.25, 100]]);
    await same("SELECT id, max(total), min(total) FROM orders", [[11n, 100, 5.25]]);
    await same("SELECT id, MAX(day) FROM orders WHERE id < 14 GROUP BY customer ORDER BY max(day), id", [
        [11n, "2026-10-03"],
        [12n, "2026-10-03"],
        [13n, "2026-11-01"],
    ]);
    await same(
        "SELECT id, max(total) FROM orders WHERE customer < 3 GROUP BY customer HAVING min(total) > 0 ORDER BY max(day), id",
        [
            [11n, 20.5],
            [12n, 100],
        ],
    );
});

test("a column beside min or max comes from the same row when only that column is read", async () => {
    await same("SELECT id FROM (SELECT id, max(total) FROM orders)", [[12n]]);
    await same(
        "WITH latest AS (SELECT customer, id, max(day) FROM orders GROUP BY customer) SELECT o.total FROM orders o JOIN latest USING (id) ORDER BY id",
        [[5.25], [100], [null], [7.5]],
    );
});

test("a question can stand in another one", async () => {
    await same("SELECT name FROM customers WHERE id IN (SELECT customer FROM orders WHERE total > 6)", [
        ["Ada"],
        ["Bob"],
    ]);
    await same("SELECT name FROM customers WHERE id NOT IN (SELECT customer FROM orders)", [["Dora"]]);
    await same("SELECT name FROM customers WHERE id IN ((SELECT customer FROM orders))", [["Ada"], ["Bob"], ["Cem"]]);
    await same("SELECT name FROM customers WHERE city NOT IN (SELECT city FROM customers WHERE id > 2)", []);
    await same("SELECT id FROM orders WHERE total = (SELECT max(total) FROM orders)", [[12n]]);
    await same("SELECT (SELECT name FROM cities WHERE id = 99), (SELECT id FROM cities ORDER BY id DESC)", [
        [null, 4n],
    ]);
    await same(
        "SELECT month, n FROM (SELECT substr(day, 6, 2) AS month, count(*) AS n FROM orders GROUP BY 1) WHERE n > 2",
        [["10", 3n]],
    );
    await same("SELECT EXISTS (SELECT 1 FROM orders WHERE id = 10), EXISTS (SELECT 1 FROM orders WHERE id = 1)", [
        [1n, 0n],
    ]);
});

test("a question in another one can use the row around it", async () => {
    await same("SELECT name, (SELECT count(*) FROM orders WHERE customer = c.id) FROM customers c", [
        ["Ada", 2n],
        ["Bob", 1n],
        ["Cem", 1n],
        ["Dora", 0n],
    ]);
    await same("SELECT name FROM customers c WHERE EXISTS (SELECT 1 FROM orders WHERE customer = c.id AND total > 6)", [
        ["Ada"],
        ["Bob"],
    ]);
    await same("SELECT name FROM customers c WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer = c.id)", [
        ["Dora"],
    ]);
    await same("SELECT id FROM orders o WHERE total = (SELECT max(total) FROM orders WHERE customer = o.customer)", [
        [10n],
        [12n],
        [14n],
    ]);
    await same(
        "SELECT name, (SELECT day FROM orders WHERE customer = c.id ORDER BY day DESC LIMIT 1) AS last FROM customers c ORDER BY last",
        [
            ["Dora", null],
            ["Ada", "2026-10-03"],
            ["Bob", "2026-10-03"],
            ["Cem", "2026-11-01"],
        ],
    );
});

test("in a question for each row, one row of a table can belong to very many of another one", async () => {
    const long = (name: string, keyOf: (n: number) => bigint): Table => {
        const rows = Array.from({ length: 140_000 }, (_, n) => [keyOf(n)]);
        return { ...tableOf(name, ["city INTEGER"], []), rows: () => inPieces(rows) };
    };
    const tables = [...SHOP, long("signs", () => 3n), long("streets", (n) => (n === 0 ? 3n : 9n))];
    const count = "SELECT count(*) FROM streets JOIN signs ON streets.city = signs.city WHERE streets.city = cities.id";
    const { rows } = await answer(`SELECT name, (${count}) FROM cities WHERE id > 1`, tables);
    assert.deepEqual(rows, [
        ["Rome", 0n],
        ["Bern", 140_000n],
        ["Atlantis", 0n],
    ]);
});

test("answers are put together with UNION, EXCEPT and INTERSECT", async () => {
    await same("SELECT 1 UNION ALL SELECT 1 UNION ALL SELECT 2", [[1n], [1n], [2n]]);
    await same("SELECT city FROM customers UNION SELECT id FROM cities ORDER BY 1", [[null], [1n], [2n], [3n], [4n]]);
    await same("SELECT id FROM cities EXCEPT SELECT city FROM customers ORDER BY id", [[3n], [4n]]);
    await same("SELECT id FROM cities INTERSECT SELECT city FROM customers ORDER BY id DESC", [[2n], [1n]]);
    await same("SELECT 1 AS n UNION SELECT NULL UNION SELECT 1 UNION SELECT NULL ORDER BY n", [[null], [1n]]);
    await same("SELECT id FROM orders UNION ALL SELECT id FROM cities ORDER BY id DESC LIMIT 3", [[14n], [13n], [12n]]);
});

test("WITH names a question for the ones behind it, and one that reads itself goes on until nothing is new", async () => {
    await same(
        "WITH large AS (SELECT * FROM orders WHERE total > 6), names(id, who) AS (SELECT id, name FROM customers) SELECT who, total FROM large JOIN names ON names.id = customer",
        [
            ["Ada", 20.5],
            ["Bob", 100],
        ],
    );
    await same(
        "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 5) SELECT sum(i), max(i) FROM n",
        [[15n, 5n]],
    );
    await same("WITH RECURSIVE n(i) AS (VALUES (0) UNION SELECT (i + 3) % 7 FROM n) SELECT i FROM n ORDER BY i", [
        [0n],
        [1n],
        [2n],
        [3n],
        [4n],
        [5n],
        [6n],
    ]);
    await same("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n) SELECT i FROM n LIMIT 3", [
        [1n],
        [2n],
        [3n],
    ]);
});
