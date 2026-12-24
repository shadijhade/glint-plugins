// Tests what SQLite does with the columns of a table besides keeping them: it works some out, gives old rows a default,
// and takes the rules for them in more than one way. SQLite 3.50.4 made the database, through Python's `sqlite3`.

import assert from "node:assert/strict";
import { test } from "node:test";
import { unzipped } from "./bytes.ts";
import { opened } from "./open.ts";

/*
CREATE TABLE worked (a, half REAL AS (a), quarter AS (half / 4), amount NUMERIC AS (a || '.0'), written TEXT AS (a),
    word TEXT COLLATE NOCASE AS (substr('teaTEA', a, 3)));
INSERT INTO worked (a) VALUES (1), (4);
CREATE VIEW used AS SELECT half / 2, amount / 3, written || '!', word = 'Tea' FROM worked;
CREATE VIEW words AS SELECT word, count(*) AS n FROM worked GROUP BY word;
CREATE TABLE ahead (last AS (middle + 1), middle AS (first * 2), first INTEGER);
INSERT INTO ahead (first) VALUES (5), (6);
CREATE VIEW numbers AS SELECT rowid AS number, last FROM ahead;
CREATE TABLE grown (a);
INSERT INTO grown VALUES ('old');
ALTER TABLE grown ADD COLUMN whole INTEGER DEFAULT (5);
ALTER TABLE grown ADD COLUMN below REAL DEFAULT (-(2));
ALTER TABLE grown ADD COLUMN text TEXT DEFAULT ('it''s');
ALTER TABLE grown ADD COLUMN bytes BLOB DEFAULT (x'ff');
ALTER TABLE grown ADD COLUMN made TEXT DEFAULT (CAST('7 days' AS INTEGER));
ALTER TABLE grown ADD COLUMN amount NUMERIC DEFAULT '1.0';
CREATE TABLE stamped (a, at TEXT DEFAULT (strftime('%s', 'now')));
INSERT INTO stamped VALUES (1, 'now');
CREATE TABLE ruled (x TEXT, y INTEGER, CONSTRAINT above CHECK (y > 0) PRIMARY KEY (y)) WITHOUT ROWID;
INSERT INTO ruled VALUES ('a', 1), ('b', 2);
CREATE TABLE marked ([id] [INTEGER] PRIMARY KEY, "size" "REAL" (8), 'note' 'TEXT');
INSERT INTO marked VALUES (7, 2, 3);
CREATE TABLE firm (x ANY) STRICT;
INSERT INTO firm VALUES (5), ('5');
CREATE VIEW fives AS SELECT count(*) AS n FROM firm WHERE x = 5;
CREATE TABLE prices (№ INTEGER, price€ REAL);
INSERT INTO prices VALUES (1, 2.5);
CREATE VIEW dear AS SELECT № FROM prices WHERE price€ > 2;
CREATE TABLE long (number INTEGER, code TEXT);
INSERT INTO long VALUES (9400111899223197428490, '9400111899223197428490');
CREATE VIEW longs AS SELECT number = 9400111899223197428490, number = code, code = 9400111899223197428490 FROM long;
CREATE TABLE released (name);
INSERT INTO released VALUES ('old');
ALTER TABLE released ADD COLUMN version TEXT DEFAULT 1.10;
ALTER TABLE released ADD COLUMN below TEXT DEFAULT (- 2.50);
ALTER TABLE released ADD COLUMN serial TEXT DEFAULT 99999999999999999999;
ALTER TABLE released ADD COLUMN size DEFAULT 1.10;
INSERT INTO released (name) VALUES ('new');
*/
const COLUMNS = `
H4sIAAAAAAAC/+3db2/bRBwHcNtp83drKpUoGtW0W6XJ9pZlcZqy5sHY0sxbq6XNSF1KNYbkLpfVWv6M2G1aGEIZPOIpEhJIPIYHvAPeAA94AfAACe0JjxEaMMED7s5u
68AQ4uGi70fxpb47n393/V0ka1G3/lrN8Shp9fod2yPz0rQky9I1QiRJOseOlHTsZXZMhM5l6b+dk/IfvXSS/TAd/1ZKvzL1zdTOlHTyixNfn7ib+jHlpq4kf0p+nryV
jCfeYx0AAAAA/qdhfjqWPX1afnzJs7fbtE/b1HZp8/A9VW2YFcskVmWpZpLDWqJ17Q7NkT3ad51el1jmGxa5bt6obNQsYuSNQo5s03ZvMNqgXSTF/EJBzxGX9h27Pdpa
fg7W03mHjoysD+PpWCabjQ/dPYcO2r3ufVcUQaCvr5ibRFSQyjpZN2tm1SLd3c427ZMrpFwqFAzDWCyXi8V5o3y5VFwslVm0Rx3u9ZpsXrz8197kRqO+Km5RmYpmMxn5
vlg5XsGP5MiK8Rq2Wv7wK2uWedNsBOPz2eu3T8YymUx8GOOTaVK7z4/wVPh5aCZPPvzEv//DvnOPumRz2WyY/smTx1+RV0lx+UQ0e+qU3BFB+b38MjESWHC9xgc8iuto
HNazplspf6FTPLaWs0ddUYSjExWh8O71druedl7nVV0/0JbT7wRh7rM1XSglxaKtivh4Iz/iI7GJS7R9Ulnb0sm61VipWg8SMT6roSEu69j9B7Tpl7GRS/06ot1xmnfJ
nWBid8ntxspqpbFFbplbOTLHk2qOzPFJzhFtkSWk2u15VCUq/52o+rvxWDablYcb/pbYbbP9wIvo6GbgVTxMflGOHBwvY7W+xqKusHNib/f2KKkum9VbRDtgv5+CHg6G
1ek62VyxlusbFmnUN1euvxmLZWdn5WFa3Nz17M5D2gzeJkcCCCqJZucIew4Z3Wuu1295Todq6jlXFRMcqLquD52omNsH/kLe7/cGXVFMjAwtqsTAg51emx5O7Xj4Bf1w
i/NVDG1xraizJo/u/z0g1fFU1VX5dQceS5qlWn3puHVfbbV4W8cOdsZxU7WybmnqZdK0D1yVJ1YQDL+P3eEJR9Y2Vk2WJUfXqEa+oOqbk7HM7Gx8mOD5629BN3gL53BQ
FcpiNnmnKVJYNOVI23Y9P5vtHWo3WxN+flwQayiqRBEZWUNRRTRxLRtL6zjNJlvKC8Tg8/RPeD3LdtbjPCmyav/nwwm+FfE34Bk+gUGv33RFEQ5eVIRC5+e5521D1sA3
xs1GfeM2WdoSHduK/+FzlY+/yz7X+REenZ+HBt+x2y1yiRSP1v0SmWcZ0nc8j3bJo0dEPctSjY/MNrpqUVsN33t4UxZ7+LEjls2v9EtlZOGCUHn2iTuKDOMrZbMVenvX
7ntUfCRqQTylfyaC6C0i4olwHKPIrGCoJGFEsKK2Wq/VeAxrdZZwpujk7m6zbaSpHrUts8KmxiKaZ5uIP5sr6d+k9J+sAAAAAAAAAIBxElEUeUKRlYT//P+rlP6DFQAA
AAAAAAAwZo//0YisyJP8+V9OP5PYCwAAAAAAAADGzaSszPTaTf/5/3eJvQAAAAAAAABgzETlSGKm2xskJf79/6f8+/9PsSoAAAAAAAAAY2QyIqeV7YlIIm3j3/8BAAAA
AAAAxlc0NsGe+5V5/P0/AAAAAAAAgHEVUZT0Qujv//0isRcAAAAAAAAAjI+UHEnErk34J/7z/w8SewEAAAAAAADAi+isHImVr7//fW0u+uXH5VKhYBjGYrlcLM4b5cul
4mKpXPC///+dlH7GCgAAAAAAAAB4oZxRojMzmdlYlw6MvHGxmF8w8gV6oVi4+vOn3GfB///3F4yrcUIAsAAA
`;

const { notes, tables } = await opened("columns.db", await unzipped(COLUMNS));

test("columns that are worked out hold what a column of their type makes of the value", () => {
    assert.deepEqual(tables.worked.columns, [
        "a",
        "half REAL",
        "quarter",
        "amount NUMERIC",
        "written TEXT",
        "word TEXT",
    ]);
    assert.deepEqual(tables.worked.rows, [
        [1n, 1, 0.25, 1n, "1", "tea"],
        [4n, 4, 1, 4n, "4", "TEA"],
    ]);
    assert.deepEqual(tables.used.rows, [
        [0.5, 0n, "1!", 1n],
        [2, 1n, "4!", 1n],
    ]);
    assert.deepEqual(tables.words.rows, [["tea", 2n]]);
});

test("a column can be worked out from one behind it, and its table still has the numbers of the rows", () => {
    assert.deepEqual(tables.ahead.rows, [
        [11n, 10n, 5n],
        [13n, 12n, 6n],
    ]);
    assert.deepEqual(tables.numbers.rows, [
        [1n, 11n],
        [2n, 13n],
    ]);
});

test("rows from before a column was added have its default, also if that stands in brackets", () => {
    assert.deepEqual(tables.grown.rows, [["old", 5n, -2, "it's", Uint8Array.of(255), "7", 1n]]);
    // SQLite doesn't add one that is worked out to a table with rows.
    assert.deepEqual(tables.stamped.rows, [[1n, "now"]]);
});

test("in rows from before a column of texts was added, a number as its default is as it was written", () => {
    // SQLite shortens it only in the rows that come later.
    assert.deepEqual(tables.released.rows, [
        ["old", "1.10", "-2.50", "99999999999999999999", 1.1],
        ["new", "1.1", "-2.5", "1.0e+20", 1.1],
    ]);
});

test("the key of a table is found behind another rule that no comma ends", () => {
    assert.deepEqual(notes, []);
    assert.deepEqual(tables.ruled.rows, [
        ["a", 1n],
        ["b", 2n],
    ]);
});

test("the type of a column can stand in quotes", () => {
    assert.deepEqual(tables.marked.columns, ["id INTEGER", "size REAL", "note TEXT"]);
    assert.deepEqual(tables.marked.rows, [[7n, 2, "3"]]);
});

test("ANY in a strict table takes no text for a number", () => {
    assert.deepEqual(tables.firm.rows, [[5n], ["5"]]);
    assert.deepEqual(tables.fives.rows, [[1n]]);
});

test("a name can have signs such as № and € without quotes", () => {
    assert.deepEqual(tables.prices.columns, ["№ INTEGER", "price€ REAL"]);
    assert.deepEqual(tables.prices.rows, [[1n, 2.5]]);
    assert.deepEqual(tables.dear.rows, [[1n]]);
});

test("a whole number that is too long for SQL is a real one, as SQLite has it", () => {
    assert.deepEqual(tables.long.rows, [[9400111899223197428490, "9400111899223197428490"]]);
    assert.deepEqual(tables.longs.rows, [[1n, 1n, 0n]]);
});
