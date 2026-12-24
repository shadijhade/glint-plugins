// Tests how a question that can't be answered is refused: with a sentence, and the place at which it is wrong.

import assert from "node:assert/strict";
import { test } from "node:test";
import { Mistake } from "../sql/mistake.ts";
import { answer } from "./shop.ts";

/** Asks questions in each of which a ^ stands before the mistake, and compares what is said about it. */
async function assertMistakes(sentences: Record<string, string>): Promise<void> {
    const found: Record<string, string> = {};
    for (const marked of Object.keys(sentences)) {
        const question = marked.replace("^", "");
        await assert.rejects(answer(question), (error: unknown) => {
            assert.ok(error instanceof Mistake, String(error));
            found[`${question.slice(0, error.at)}^${question.slice(error.at)}`] = error.message;
            return true;
        });
    }
    assert.deepEqual(found, sentences);
}

test("what isn't there is named, with what is", () =>
    assertMistakes({
        "SELECT * FROM ^oders": "There is no table “oders”. There are cities, customers, orders",
        "SELECT ^nme FROM cities": "There is no column “nme”. There are id, name, country, people",
        "SELECT ^c.nme FROM cities c": "There is no column “nme”. There are id, name, country, people",
        "SELECT ^x.name FROM cities c": "FROM names no “x”, but c",
        "SELECT ^x.* FROM cities": "FROM names no “x”",
        "SELECT ^id": "There is no column “id”, as FROM names no table",
        "SELECT ^lenght(name) FROM cities": "There is no function “lenght”. Is “length” meant?",
        "SELECT ^foo(1)": "There is no function “foo”",
        "SELECT * FROM ^other.cities": "There is no file “other” here. There is only shop",
        "SELECT id FROM cities UNION SELECT 1 ORDER BY ^name":
            "Behind UNION, ORDER BY takes a column of the answer. There is only id",
        "SELECT * FROM cities ORDER BY ^9": "9 means the column with this number, and there are 4",
        "SELECT * FROM cities ^JOIN customers USING (people)": "USING wants a column “people” on both sides",
    }));

test("a text between double quotes is no text, and the sentence says how to write one", () =>
    assertMistakes({
        'SELECT * FROM cities WHERE name = ^"Oslo"':
            "There is no column “Oslo”. A text stands between single quotes: 'Oslo'",
        "SELECT * FROM cities WHERE name = ^‘Oslo’": "A text stands between straight quotes, as in 'Berlin'",
        "SELECT * FROM cities WHERE name = ^'Oslo": "What begins with ' here has no end",
    }));

test("what is missing is named, with what stands in its place", () =>
    assertMistakes({
        "SELECT * FROM^": "The name of a table is missing at the end",
        "SELECT id, ^FROM cities": "A value is missing before “FROM”",
        "SELECT * FROM cities WHERE id =^": "A value is missing at the end",
        "SELECT * ^cities": "A comma or FROM is missing before “cities”",
        "SELECT * FROM cities ORDER ^id": "“BY” is missing before “id”",
        "SELECT (1 + 2 ^FROM cities": "“)” is missing before “FROM”",
        "SELECT * FROM (SELECT 1^": "“)” is missing at the end",
        "SELECT CASE WHEN 1 THEN 2^": "“END” is missing at the end",
        "SELECT 1 NOT ^2": "IN, LIKE or BETWEEN is missing before “2”",
        "SELECT id AS ^FROM cities": '“FROM” is a word of SQL. A name like that stands between "…"',
        "SELECT ^length() FROM cities": "length() takes 1 value",
        "SELECT ^substr('a')": "substr() takes 2 to 3 values",
        "SELECT ^coalesce(1)": "coalesce() takes 2 values or more",
    }));

test("what stands where it can't be is named", () =>
    assertMistakes({
        "SELECT 1 + 2^)": "“)” can't stand here",
        "SELECT ^12abc": "“12abc” is neither a number nor a name",
        "SELECT ^?": "“?” stands for a value that is given later. Write the value itself",
        "SELECT * FROM cities LIMIT 1 ^WHERE id = 2":
            "The order is SELECT, FROM, WHERE, GROUP BY, HAVING, ORDER BY, LIMIT",
        "SELECT 1; ^SELECT 2": "One question at a time: another one begins here",
        "SELECT * FROM cities WHERE ^count(*) > 1":
            "count() can't stand here. It is known only in SELECT, HAVING and ORDER BY",
        "SELECT * FROM cities HAVING ^id": "HAVING needs a GROUP BY or a function such as count()",
        "SELECT ^sum(*) FROM cities": "Only count() takes a *",
        "SELECT ^*": "* stands for the columns of a table, and FROM names none",
        "SELECT id FROM cities UNION ^SELECT id, name FROM cities":
            "This SELECT has 2 columns, and the first one has 1",
        "VALUES (1, 2), ^(3)": "There is 1 value here, and 2 in the first brackets",
        "SELECT (^SELECT 1, 2)": "This SELECT stands for one value, and it has 2 columns",
    }));

test("a name that two tables have wants to know which one is meant", () =>
    assertMistakes({
        "SELECT ^id FROM cities, customers": "More than one table has “id”. Say which one is meant, as in cities.id",
        "SELECT 1 FROM cities a JOIN cities b ON ^name = 'x'":
            "More than one table has “name”. Say which one is meant, as in a.name",
    }));

test("nothing changes a file, and what isn't known is said", () =>
    assertMistakes({
        "^DELETE FROM orders": "DELETE would change the file, and files are only read here",
        "^insert INTO orders VALUES (1)": "INSERT would change the file, and files are only read here",
        "^DROP TABLE orders": "DROP would change the file, and files are only read here",
        "^": "A question begins with SELECT, as in SELECT * FROM orders",
        "^orders": "A question begins with SELECT, as in SELECT * FROM orders",
        "SELECT row_number() ^OVER (ORDER BY id) FROM cities":
            "Functions with OVER aren't there. GROUP BY and queries in FROM are",
        "SELECT name ^REGEXP 'x' FROM cities": "REGEXP isn't there. LIKE and GLOB are",
        "SELECT * FROM cities WHERE ^(id, name) = (1, 'x')": "Several values in brackets can stand only behind IN",
    }));

test("a question that goes too deep is refused, whatever it is made of", async () => {
    for (const part of ["(", "- ", "NOT ", "CASE WHEN ", "abs(", "EXISTS (SELECT ", "(SELECT * FROM (SELECT "]) {
        await assert.rejects(answer(`SELECT ${part.repeat(20_000)}`), {
            message: "More than 100 parts stand in one another here",
        });
    }
});

test("a question that goes on for too long is refused, but not for its values in brackets", async () => {
    const [value, table, query] = ["SELECT 1", "SELECT 1 FROM a", "WITH a AS (SELECT 1)"];
    const refused = [
        ...[" + 1", " || 1", " IS NULL", " = 1", " AND 1", " UNION SELECT 1"].map((part) => ({ start: value, part })),
        ...[", a", " NATURAL JOIN a"].map((part) => ({ start: table, part })),
        { start: query, part: ", a AS (SELECT 1)" },
    ];
    for (const { start, part } of refused) {
        await assert.rejects(answer(start + part.repeat(20_000)), {
            message: /^More than (1,000|500) parts stand in a row here$/,
        });
    }
    const ids = [...Array(20_000).keys()];
    const { rows } = await answer(
        `WITH ids(id) AS (VALUES ${ids.map((id) => `(${id})`).join(", ")}) SELECT count(*) FROM ids WHERE id IN (${ids.join(", ")})`,
    );
    assert.deepEqual(rows, [[20_000n]]);
});

test("queries that stand deep in one another are answered at once", async () => {
    const nested = `${"SELECT 1 WHERE 1 IN (".repeat(60)}SELECT 1${")".repeat(60)}`;
    assert.deepEqual((await answer(nested)).rows, [[1n]]);
});
