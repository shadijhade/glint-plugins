// Tests joins with USING and NATURAL, which make one of two columns. Unless it is said, all answers are those of SQLite
// 3.50.4 for the same tables, by the module `sqlite3` of Python 3.13.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Plain } from "../data/values.ts";
import { answer, tableOf } from "./shop.ts";

const TABLES = [
    tableOf(
        "old",
        ["id INTEGER", "name TEXT"],
        [
            [1n, "Ada"],
            [2n, "Bob"],
        ],
    ),
    tableOf(
        "new",
        ["id INTEGER", "city TEXT"],
        [
            [2n, "Oslo"],
            [3n, "Rome"],
        ],
    ),
    tableOf(
        "notes",
        ["id INTEGER", "note TEXT"],
        [
            [1n, "first"],
            [3n, "third"],
            [4n, "fourth"],
        ],
    ),
    tableOf("years", ["id INTEGER", "year INTEGER"], [[100n, 2026n]]),
];

/** Asks these tables, and compares the rows in their order. */
async function same(question: string, expected: Plain[][]): Promise<void> {
    assert.deepEqual((await answer(question, TABLES)).rows, expected, question);
}

test("a column that an outer join makes one of two has the value of the side that has one", async () => {
    const all = [
        [1n, "Ada", null],
        [2n, "Bob", "Oslo"],
        [3n, null, "Rome"],
    ];
    await same("SELECT * FROM old FULL JOIN new USING (id) ORDER BY id", all);
    await same("SELECT * FROM old NATURAL FULL JOIN new ORDER BY id", all);
    await same("SELECT * FROM old RIGHT JOIN new USING (id) ORDER BY id", all.slice(1));
    await same("SELECT id, old.id, new.id FROM old FULL JOIN new USING (id) ORDER BY 1", [
        [1n, 1n, null],
        [2n, 2n, 2n],
        [3n, null, 3n],
    ]);
    await same("SELECT * FROM old FULL JOIN new USING (id) FULL JOIN notes USING (id) ORDER BY id", [
        [1n, "Ada", null, "first"],
        [2n, "Bob", "Oslo", null],
        [3n, null, "Rome", "third"],
        [4n, null, null, "fourth"],
    ]);
});

test("another table's column with the same name keeps its own values beside it", async () => {
    // SQLite refuses the first question of these, as it can't tell the two columns apart.
    await same("SELECT * FROM old FULL JOIN new USING (id) JOIN years ON year = 2026 ORDER BY 1", [
        [1n, "Ada", null, 100n, 2026n],
        [2n, "Bob", "Oslo", 100n, 2026n],
        [3n, null, "Rome", 100n, 2026n],
    ]);
    await same("SELECT * FROM years JOIN (old FULL JOIN new USING (id)) ON year = 2026 ORDER BY 3", [
        [100n, 2026n, 1n, "Ada", null],
        [100n, 2026n, 2n, "Bob", "Oslo"],
        [100n, 2026n, 3n, null, "Rome"],
    ]);
    await same("SELECT count(years.id) FROM old FULL JOIN new USING (id) JOIN years ON year = 2026", [[3n]]);
    await assert.rejects(answer("SELECT id FROM old FULL JOIN new USING (id) JOIN years ON year = 2026", TABLES), {
        message: "More than one table has “id”. Say which one is meant, as in old.id",
    });
});

test("an outer join in brackets is joined by the column that it made", async () => {
    await same("SELECT * FROM notes JOIN (old FULL JOIN new USING (id)) USING (id) ORDER BY id", [
        [1n, "first", "Ada", null],
        [3n, "third", null, "Rome"],
    ]);
    await same("SELECT * FROM notes FULL JOIN (old FULL JOIN new USING (id)) USING (id) ORDER BY id", [
        [1n, "first", "Ada", null],
        [2n, null, "Bob", "Oslo"],
        [3n, "third", null, "Rome"],
        [4n, "fourth", null, null],
    ]);
});

test("a name alone means the column that the join made, even if several tables in the brackets have it", async () => {
    await same("SELECT id, note FROM old RIGHT JOIN (new JOIN notes ON new.id = notes.id) USING (id)", [[3n, "third"]]);
    await same("SELECT id, note FROM old FULL JOIN (new JOIN notes ON new.id = notes.id) USING (id) ORDER BY id", [
        [1n, null],
        [2n, null],
        [3n, "third"],
    ]);
    await same(
        "SELECT id, notes.id FROM old LEFT JOIN (new JOIN notes ON new.id < notes.id) USING (id) ORDER BY 1, 2",
        [
            [1n, null],
            [2n, 3n],
            [2n, 4n],
        ],
    );
});

test("a NATURAL join takes the first of several columns with the same name", async () => {
    await same("SELECT * FROM old JOIN years ON year = 2026 NATURAL JOIN notes", [[1n, "Ada", 100n, 2026n, "first"]]);
});

test("a NATURAL join doesn't guess which columns belong together if both sides have the name twice", async () => {
    // SQLite joins the first ones and the second ones.
    const pairs = "WITH pairs AS (SELECT * FROM old JOIN notes ON old.id <= notes.id)";
    await assert.rejects(answer(`${pairs} SELECT count(*) FROM pairs NATURAL JOIN pairs AS others`, TABLES), {
        message: "More than one table has “id”. Say which one is meant, as in pairs.id",
    });
});

test("in ORDER BY, a name that several tables have means the first of their columns that * stands for", async () => {
    await same("SELECT * FROM old JOIN notes ON old.id < notes.id ORDER BY id DESC, note", [
        [2n, "Bob", 4n, "fourth"],
        [2n, "Bob", 3n, "third"],
        [1n, "Ada", 4n, "fourth"],
        [1n, "Ada", 3n, "third"],
    ]);
    await same("SELECT new.* FROM old RIGHT JOIN new USING (id) JOIN notes ON notes.id > new.id ORDER BY id", [
        [2n, "Oslo"],
        [2n, "Oslo"],
        [3n, "Rome"],
    ]);
    await assert.rejects(answer("SELECT name FROM old JOIN notes ON old.id < notes.id ORDER BY id", TABLES), {
        message: "More than one table has “id”. Say which one is meant, as in old.id",
    });
});

test("a name in brackets doesn't mean a column of the tables before them", async () => {
    const year = "(SELECT year FROM years) ON id < year";
    await same(`SELECT note, name, year FROM notes JOIN (old JOIN ${year}) ON notes.id = old.id`, [
        ["first", "Ada", 2026n],
    ]);
    const either = `old FULL JOIN new USING (id) JOIN ${year}`;
    await same(
        `SELECT note, name, city FROM notes JOIN (${either}) ON notes.id = coalesce(old.id, new.id) ORDER BY 1`,
        [
            ["first", "Ada", null],
            ["third", null, "Rome"],
        ],
    );
    await assert.rejects(
        answer("SELECT note FROM notes JOIN (old JOIN new ON old.id = notes.id) ON year = 1", TABLES),
        {
            message: "FROM names no “notes”, but old, new",
        },
    );
});
