// Tests how SQLite databases are read. All of them were made by SQLite 3.50.4, through Python's `sqlite3`, and are
// packed with gzip here, as most of a small database is empty.

import assert from "node:assert/strict";
import { test } from "node:test";
import { openSource } from "../readers/open.ts";
import { BROKEN, type Bytes, joined, unzipped, utf8 } from "./bytes.ts";
import { counted, opened, rowsOf, withFile } from "./open.ts";

/*
CREATE TABLE kinds (id INTEGER PRIMARY KEY, value, 'a "name"' TEXT);
INSERT INTO kinds VALUES (-3, NULL, ''), (0, 0, 'ä€😀'), (1, 1, NULL), (2, -128, NULL), (3, 32767, NULL),
    (4, -8388608, NULL), (5, 2147483647, NULL), (6, 140737488355327, NULL), (7, -9223372036854775808, NULL),
    (9223372036854775807, 0.1, NULL);
INSERT INTO kinds (id, value) VALUES (8, x'00ff'), (9, x''), (10, 1e300), (11, -0.5);
*/
const KINDS = `
H4sIAAAAAAAC/+3XP0vDQBgG8CfJ26atqVdQ6OjRpQrFxcFF0CpBilU0ZrBukUYo9g9o66ZWXUS/gIogQkfBWRw6iKujmyDqBxB3qUmoCIL0C7w/7j3u
PR7uhptueSlfqrtyvbZZcepyDAkoCqakBKB5peKX4hX96XvRMHo8GPfDogVvMMYYY4wxxhhj7B+rip5MJpX9gbqzVnY3StXiVjCpM5aZtU1pZ6fzpgy2
5HCpKHMLtjlrWnLRys1nrYKcMwsZue2UG25Gph2ZqjoVN5WWtrlij/h/837hQHyKN/EsnsSjeBB34kZciUOxI2rCESf8AowxxhhjjDHGWA9GH0FH+6Xb
xfxud/x94giNC4oSDIQjhATQMdqdLj8zeXvmOzd0QhjN7mmxMCGEvSAVCREoWOtE0PxMWCOo3lZIJShokkKIIu6lIkP3rdeD64/L0yb93PJFQPwb4BNb
swAgAAA=
`;

test("values of every kind and width are read as they were written", async () => {
    const { kind, notes, tables } = await opened("kinds.db", await unzipped(KINDS));

    assert.equal(kind, "SQLite");
    assert.deepEqual(notes, []);
    assert.deepEqual(tables.kinds.columns, ["id INTEGER", "value", 'a "name" TEXT']);
    assert.deepEqual(tables.kinds.rows, [
        [-3n, null, ""],
        [0n, 0n, "ä€😀"],
        [1n, 1n, null],
        [2n, -128n, null],
        [3n, 32767n, null],
        [4n, -8388608n, null],
        [5n, 2147483647n, null],
        [6n, 140737488355327n, null],
        [7n, -9223372036854775808n, null],
        [8n, Uint8Array.of(0, 255), null],
        [9n, new Uint8Array(0), null],
        [10n, 1e300, null],
        [11n, -0.5, null],
        [9223372036854775807n, 0.1, null],
    ]);
});

/*
CREATE TABLE stock (place TEXT, 'count' INTEGER, product TEXT COLLATE NOCASE, price REAL,
    PRIMARY KEY (product, place)) WITHOUT ROWID;
INSERT INTO stock VALUES ('Oslo', 3, 'tea', 2), ('Rome', 5, 'Coffee', 4.5), ('Bern', NULL, 'tea', 2.25);
CREATE TABLE grown (id INTEGER PRIMARY KEY, name TEXT);
INSERT INTO grown VALUES (1, 'old');
ALTER TABLE grown ADD COLUMN size INTEGER DEFAULT 7;
ALTER TABLE grown ADD COLUMN note TEXT DEFAULT 'it''s new';
INSERT INTO grown VALUES (2, 'new', 9, 'said');
CREATE TABLE sums (a INTEGER, b INTEGER, total INTEGER GENERATED ALWAYS AS (a + b) VIRTUAL,
    twice INTEGER AS (a * 2) STORED);
INSERT INTO sums (a, b) VALUES (1, 2), (10, 20);
CREATE VIEW cheap AS SELECT product, min(price) AS price FROM stock GROUP BY product;
CREATE VIEW named (what, 'how much') AS SELECT product, price FROM cheap ORDER BY 1 DESC;
CREATE INDEX by_price ON stock (price);
*/
const SHOP = `
H4sIAAAAAAAC/+3bz2/SYBgH8L6lhW0Zqwq1LtHkuQFuMVFjPBnXwbtJZKuWTsbJdNCNRqALdKLe2NF/axf/BKMHz54W48Wjb1sYLDHxOs33k/Sl78/n
7cvLoaGtv6z5oUeHwaDnhvRQuiYxJm0QSZK0LA5VmlkQhzKXZ9LfLUv3Puaz4iSdXZM0d+XLylb2a7YrMgAAAAAAAFfX03TauGOwpt9ve+8O3r8+Hvgt
bxgGrTdq2eamw6m6W+H7NK0ia5fiairG+VJPzeiGsTB+8tb3Rn2357XjZNL5VZU3KC6g4qjjhutU6AQj6p20OoUSmXWq8xovO3Q8CNonLVGdBNmyrR1q
dTz3mCy7wm3abNJ9qvB62VeScI+icHGLOJkPl/T7w9g9vz+ZdFQ7Fym5oG3b2nsRRZp0GF9PZQxdZ6dq6B50veFJbxgdyiSWY27WOEUlVHTFKjl8m9vr
dDA7DYPQ7U6ztM13uS06VsisNcxmPZqD6LhGByUxb9vZM2uiyyia1LRL0uIuPShR3bFsXimNFTljGAYbH8VzOhoEo36cpC7NKi6iot++GOqFXd0x7SY9
5831+Ashh+876zT0P8ziVfiWuVdz6LFoEoRJk4vCgh8WCkPqe6NCaXybxdM4NZKlidYvTuTLizPZKF23NY1XaAUn/bAwW6TJYiexylatFnXftcpmnU93
gxhSLM3cFUR7b7pforFLJWpUnWfWnkO21ahWlsTGTmlnkvZZO9N+4EcOAAAAAAAAcEXl1ZwuZULP3fQG/Q05KbylruosUw4ODz3PDnqeunEjqVgRrRkT
ra1hN0jJ0X/zsvZd0n6JBAAAAAAAAAD+bVlZlXJM73ujxaHrt9MsJeWCbju5/z+P7v/PsUgAAAAAAAAA/4WMrDDGlvL5NFMWGZPl5Pn/T5L2U/smPgAA
AAAAAADgCrupZFb16TP+s8f+c0omp0/fCZi8IrCssJwuT94A+A33lh4iAFAAAA==
`;

test("the rows of a table WITHOUT ROWID come in the order of its key, and its columns in that of the table", async () => {
    const { tables } = await opened("shop.db", await unzipped(SHOP));

    assert.deepEqual(tables.stock.columns, ["place TEXT", "count INTEGER", "product TEXT", "price REAL"]);
    assert.deepEqual(tables.stock.rows, [
        ["Rome", 5n, "Coffee", 4.5],
        ["Bern", null, "tea", 2.25],
        // It was given as a whole number, and the column makes it a real one.
        ["Oslo", 3n, "tea", 2],
    ]);
});

test("rows from before a column was added have its default", async () => {
    const { tables } = await opened("shop.db", await unzipped(SHOP));

    assert.deepEqual(tables.grown.rows, [
        [1n, "old", 7n, "it's new"],
        [2n, "new", 9n, "said"],
    ]);
});

test("columns that SQLite works out have their values, whether they stand in the file or not", async () => {
    const { tables } = await opened("shop.db", await unzipped(SHOP));

    assert.deepEqual(tables.sums.rows, [
        [1n, 2n, 3n, 2n],
        [10n, 20n, 30n, 20n],
    ]);
});

test("a view has the rows of its question, also when it reads another view", async () => {
    const { tables } = await opened("shop.db", await unzipped(SHOP));

    assert.deepEqual(tables.cheap.rows, [
        ["Coffee", 4.5],
        ["tea", 2],
    ]);
    assert.deepEqual(tables.named.columns, ["what TEXT", "how much"]);
    assert.deepEqual(tables.named.rows, [
        ["tea", 2],
        ["Coffee", 4.5],
    ]);
});

// PRAGMA encoding = 'UTF-16le'; CREATE TABLE "größe" ("wört" TEXT); INSERT INTO "größe" VALUES ('ä€😀'), ('plain')
const UTF16LE = `
H4sIAAAAAAAC/+3XPQrCQBAF4LeLIIgSCy2FTSptbKwFo9il8aewjaCixB9CwNrW2mN4ICttxBOItZMQIRYeQHgfO48ZducAOxp4y2hm5ttw7UemhTKU
QscYADqtDyWVy8zZu180msdKKV62TpBDRERERERERKmVytu2rQ7VCD6mCDDDAiFeuH11uoch+nAxljSSLrrwkt7JPHNkrkvuZQ4RJXO8MZFsIP6ba+sB
6ylBRERERERERH+sqLW9QwAfS2xQULp2x9m0L7i+AcJbuGsAIAAA
`;
// The same with 'UTF-16be'.
const UTF16BE = `
H4sIAAAAAAAC/+3XvWoCQRSG4XfGQCAomyIpA7NbxcbGWtAEu21iLNKuoEHxj2UhddrUuYxcUKqkCV6BWHtWFLZLLXwPcz7OgTnTz/NTOi3GYbLKF1kR
2lzjHN0QAH+sE2d1UZlr/M/T+rhplMvRJ3ZERERERERE5GjmLuM4du+3FGSMmDPmlZwdv9XO88iAPj2GlsGyxwPpoU8qC4nN95ZvNuf2ZHK42+fFsln+
zX20IdpaiIiIiIiIiMgZq3sfs2ZOxpTllfN3/IWv784Pe7xdASsAIAAA
`;

test("texts are read in all encodings that a database can have", async () => {
    for (const packed of [UTF16LE, UTF16BE]) {
        const { tables } = await opened("a.db", await unzipped(packed));
        assert.deepEqual(tables, { größe: { columns: ["wört TEXT"], rows: [["ä€😀"], ["plain"]] } });
    }
});

/*
CREATE TABLE long (id INTEGER PRIMARY KEY, bytes BLOB, words TEXT);
INSERT INTO long …: rows 1 to 5 with zeroblob(50000) and 'row ' || i;
CREATE TABLE ends (words TEXT);
INSERT INTO ends VALUES (replace(printf('%.*c', 10000, 'x'), 'x', 'and so on, ') || 'the end');
*/
const LONG = `
H4sIAAAAAAAC/+3Z3W9TdRzH8XO6bqBuFpQ5FR9+PjK0omzgEypsWOdkPJUqzF2NrCoJ60m6Jo3xypD0wmR/h/8A8T/xRv8UbjyHaNQrb0xov7xeofSd
JiXkQ87Fl127unFr0E3fFP3d7UFazg5leZ6dSynLsnr52sr+Vvvzs7/k2X+rZyd+OjJXfbmxlzV+Ln8DAACAh8NSbWZhfj5fH2zfvN3t9nb2qtfK+XZr
pdNKnZXVjVaqPkmLw6JfvnVaNzrHr+cHqu/8ePj+l24XvW+rV+1fX6o+SYu3dtL6pU5rrdVOV9rrF1fam+lCa7OZbn4/6O6l1Y3Lq830jz94ujrkG/eq
v9e5xr38rn+e8XdntFWfyUb7zQVbwIN3rHwkpzySMC6Olo9kzSMJ46JRPpK5RxLGxNnq5/l1OwAAAEB40yYAAACA8GZMAAAAAOEdMAEAAACEd9AEAAAA
EN4jJgAAAIDwHjUBAAAAhPeYCQAAACC8WRMAAABAeHMmAAAAgPAeNwEAAAAAAAAATKx+MUwny/dDpgAAAIDwDpsAAAAAwnvCBAAAABDekyYAAACA8I6Y
AAAAAMKbNwEAAACE95QJAAAAILwFEwAAAEB4T5sAAAAAwnvGBAAAABDesyYAAAAAAAAAgInVL4ZpqXx/zhQAAAAQ3vMmAAAAgPBeMAEAAACE96IJAAAA
ILxkAgAAAAjvJRMAAABAeC+bAAAAAMJ7xQQAAAAQ3qsmAAAAgPBeMwEAAACE97oJAAAAAAAAAGBi9YthWi7fF00BAAAA4R03AQAAAIT3hgkAAAAgvDdN
AAAAAOE1TQAAAADhvWUCAAAACO+ECQAAACC8t00AAAAA4b1jAgAAAAjvpAkAAAAgvCUTAAAAAAAAAMDE6hfDdKp8P2UKAAAACO+0CQAAACC8d00AAAAA
4b1nAgAAAAjvfRMAAABAeB+YAAAAAML70AQAAAAQ3hkTAAAAQHgfmQAAAADC+9gEAAAAEN4nJgAAAAAAAACAidUvhun0XBn1/G42u3vwt+m1Mhh7d0Zb
9ZlstN9csAU8eMfKR3LKIwnj4mj5SNY8kjAuGuUjmXskYVxMVfd/Prtb3v/GAAAA/kfl/T/t/odxsXz//s9/zcpfRDH6/Uxe3//lh+3eTtorUtFrJiml
lFJKKaWUD2+Wl+Jq+TpvDymllFJKKaWUMvz/AXxqCymllFJKKaWUMvz937KFlFJKKaWUUkoZ/v7/zBZSSimllFJKKWX4+3/NFlJKKaWUUkopZfj7/3Nb
SCmllFJKKaWU4e//dVtIKaWUUkoppZTh7/8vbCGllFJKKaWUUoa//y/YQkoppZRSSimlDH//b9hCSimllFJKKaUMf/9ftIWUUkoppZRSShn+/r9kCyml
lFJKKaWUMvz9f9kWUkoppZRSSill+Pv/ii2klFJKKaWUUsrw9/9VW0gppZRSSimllOHv/7YtpJRSSimllFLK8Pf/NVtIKaWUUkoppZTh7/+OLaSUUkop
pZRSyvD3/5e2kFJKKaWUUkopw9//X9lCSimllFJKKaUMf/9ft4WUUkoppZRSShn+/r9hCymllFJKKaWUMvz9v2kLKaWUUkoppZQy/P3/tS2klFJKKaWU
Usrw9/+WLaSUUkoppZRSyvD3f2YLKaWUUkoppZQyaA6+66Zub+cPxekT1QCwBQA=
`;

test("values that are longer than a page are read to their end, and what stands behind them, too", async () => {
    const { tables } = await opened("long.db", await unzipped(LONG));

    assert.deepEqual(tables.long.rows[4], [5n, new Uint8Array(50_000), "row 5"]);
    assert.deepEqual(tables.ends.rows, [[`${"and so on, ".repeat(10_000)}the end`]]);
});

test("a value of more bytes than there is memory for is refused before it is read", async () => {
    /** A number as SQLite writes it, with four bytes: the highest seven bits come first. */
    const inFour = (number: number) => [21, 14, 7, 0].map((bits) => ((number >> bits) & 127) | (bits ? 128 : 0));
    const size = 2 ** 24 + 1;
    // The second page gets a row whose only values are nothing and so many bytes, and the file as many as it needs.
    const file = joined([await unzipped(WIDE), new Uint8Array(size)]);
    file.set([13, 0, 0, 0, 1, 0, 0, 0, 0, 16], 65_536);
    file.set([...inFour(size + 6), 1, 6, 0, ...inFour(size * 2 + 12)], 65_536 + 16);
    await assert.rejects(opened("a.db", file), { message: "A part of the file is too large to be read here" });
});

test("a long value isn't read if nobody asks for it", async () => {
    await withFile("long.db", await unzipped(LONG), async (item) => {
        assert.ok(item.size > 350_000);
        const { file, readSoFar } = counted(item);
        const { tables } = await openSource(file, { most: Infinity, watch: async () => {} });
        const rows = await rowsOf(tables[0], [0]);
        assert.deepEqual(rows.at(-1), [5n]);
        assert.ok(readSoFar() < 30_000, `${readSoFar()} bytes were read`);
    });
});

/*
PRAGMA page_size = 512;
CREATE TABLE deep (id INTEGER PRIMARY KEY, words TEXT);
INSERT INTO deep …: rows 1 to 70, each with 400 times the letter x;
CREATE TABLE keys (a INTEGER, b TEXT, PRIMARY KEY (b, a)) WITHOUT ROWID;
INSERT INTO keys …: rows 100 down to 1, each with 80 times the letter x;
*/
const DEEP = `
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
`;

test("a tree of several levels gives all rows once and in their order", async () => {
    const { tables } = await opened("deep.db", await unzipped(DEEP));

    const numbers = (count: number) => Array.from({ length: count }, (_, index) => BigInt(index + 1));
    assert.deepEqual(
        tables.deep.rows,
        numbers(70).map((id) => [id, "x".repeat(400)]),
    );
    assert.deepEqual(
        tables.keys.rows,
        numbers(100).map((a) => [a, "x".repeat(80)]),
    );
});

// PRAGMA page_size = 65536; CREATE TABLE t (a, b); INSERT INTO t VALUES (1, 'one'), (2, printf('%.*c', 70000, 'z'))
const WIDE = `
H4sIAAAAAAAC/+3aMUoDURAG4HlvNWARUijYPrBREBsLW6Nsl0bNBRJYQTAGZLGwthCP4V08hYW1N7CLm0qwSRcUvo/5BwammnquLkY3bVOu5/ezSVuO
I1JKcVpKROQuVfxIXTZ+zavkOHrZ6S+XF+/RFQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA
AAAAAOu3l3q7g0E6aSfT26Zt8/llPRzXZTw8G9WlLfuTwzI96HeL+eMzFl9dAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA
AAAAAAAAAAAAAAAAAIBVnl4f8mZ6fpvlRwAAAAAAAADg/4uIqpeqre35XbN8DXARAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA
AAAAAAAAAAAAAAAAAAAAAAAAAAD4cwIAAADW7RsqtcdsAAADAA==
`;

test("the largest pages are read, whose size doesn't fit into its place", async () => {
    const { tables } = await opened("wide.db", await unzipped(WIDE));
    assert.deepEqual(tables.t.rows, [
        [1n, "one"],
        [2n, "z".repeat(70_000)],
    ]);
});

// Made with 1 KB pages, of which the last 32 bytes are kept free as its head says:
// CREATE TABLE t (a, b); INSERT INTO t VALUES (1, printf('%.*c', 3000, 'q')), (2, 'two')
const RESERVED = `
H4sIAAAAAAAC/wsO9MksSVVIyy/KTSxRMGZgYWBkVHBQUGBgYGCFYhhggWIYYGQgDFgZ9LpEeEGKmXczANEoGAWjgDpAmZFNnJ+f0bwkMSkntaSEyTnI
1THEVSHE0cnHVaFEQSNRRyFJk5AhoLzJxJzLwFwGJEbBKBgFtAPsTMyMwkwl5fnTbRhZONfVFtIWAG1kJsJVLIWjYBSMgmEJiGmjj4bSKBgFIzb/M4yG
0igYBUM8E5MJAI4mdiIAFAAA
`;

test("bytes at the end of each page that an extension keeps for itself are no part of a value", async () => {
    const { tables } = await opened("reserved.db", await unzipped(RESERVED));
    assert.deepEqual(tables.t.rows, [
        [1n, "q".repeat(3000)],
        [2n, "two"],
    ]);
});

// PRAGMA journal_mode = WAL; CREATE TABLE t (a); INSERT INTO t VALUES (1)
const WAL = `
H4sIAAAAAAAC/+3XsQkCQRCF4dlBBANZA8F0Qk0EsQFP2ewS9Ro44YQDRZCpwiKtxMAVNTExMZL/473gwTQw23XZemP70/lYu81lIKqyMBMRffUt5HY+
9jcq08uw/ziOV8kBAAAAAAA/Z6E7ijHMvN4dGnddbVJRJauKZZnMbVxPnr/5TXIAAAAAAMAf0qC9O0fikoEAIAAA
`;

test("a note says when the newest changes can stand in another file", async () => {
    const { notes, tables } = await opened("app.db", await unzipped(WAL));
    assert.deepEqual(notes, [
        "While a program has this file open, its newest changes can stand in “app.db-wal” and be missing here",
    ]);
    assert.deepEqual(tables.t.rows, [[1n]]);
});

/*
CREATE VIRTUAL TABLE words USING fts5(body);
INSERT INTO words VALUES ('hello there');
CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT);
INSERT INTO notes VALUES (1, 'hello');
CREATE VIEW broken AS SELECT missing FROM notes;
*/
const WORDS = `
H4sIAAAAAAAC/+3b72vTQBgH8Lv8aGq1zV4ocYjshhttocpg+L7tjLPYrZpmzr3ZbJusC20TSULnBoIFX+2P8oX4x4hv9IX4wldekrGlY8W3o3w/XNK7
e5rnuOPehCTt100ntNmh5486IVsnC4RSUmWMECLzQyGXsvyQUm1K/k8mT87u5qOL84+J+kXdL/wonBVW8l/zIe8AAAAAAAC4qfRs5t7iYnYwduzjru8N
bDc5bxh6zdTZm4a+y5IeVmuztt7UN0w2coLAcfvsudHaYq4X2kFTyWiaRk/CTndoxz3xSTlPY9bqTT35Jys5Fmtsm/qmbrBXRmOrZuyxl/pehXU964SZ
+luz/C6jaKurdCLG6Y493woOep576PTT9cxU8mI6VCwNpnOPy2y3Yb5o7ZjMaO02nlmyohWLdKKkRrC8XuCcTjfk68Y4jxVnziQ4ZfVmq17elzLRKB+n
pxHabjjVkGZMJIrNHqS3VvZFRVtaopP11ACO9eGiIl6XmPcXS4Hdd6wKC21/VGHv+65XSSdPh8tXVm5fULTl5Ssr1wk7lzXh2jXjgdlz6Q693iBZsyqN
dlK2d5k+Pl3sR8PcqTXPc8cRttNubG+ywzB4Woq2UDm6NxfVb0T9rv7kPwAAAAAAAABwQz38/ImjIqnyxv3M2pE9HHpUEKgcHtm+TQVRysk8vEAFNSeS
legaSml00FxUV/8SXgAAAAAAAABg7sjSrTtUyMf3/78ILwAAAAAAAAAwJwpUJI/iFwRY/HJAcv+P5/8AAAAAAAAA80miIikIyfv/vwkvAAAAAAAAADBH
bosP6Nj2A8dzpeT5/x/CCwAAAAAAAADMlSwViRZ/BfAP8M/7zgBwAAA=
`;

test("a table that needs an extension is named in a note, and what it keeps comes last", async () => {
    await withFile("words.db", await unzipped(WORDS), async (item) => {
        const { tables, notes } = await openSource(item, { most: Infinity, watch: async () => {} });
        assert.deepEqual(notes, ["“words” isn't shown. SQLite needs its extension fts5 for it"]);
        const names = tables.map(({ name }) => name);
        assert.deepEqual(names, ["notes", "words_data", "words_idx", "words_content", "words_docsize", "words_config"]);
    });
});

test("a view that asks for what isn't there says so", async () => {
    await assert.rejects(opened("words.db", await unzipped(WORDS)), {
        message: "The view “broken” can't be read. There is no column “missing”. There are id, body",
    });
});

test("a file that is no database is said to be none, and one that is encrypted, too", async () => {
    const random = Uint8Array.from({ length: 4096 }, (_, at) => (at * 167 + (at >> 8) * 31) % 256);
    await assert.rejects(opened("Thumbs.db", utf8("not a database")), { message: "This is no SQLite database" });
    await assert.rejects(opened("a.sqlite", new Uint8Array(0)), { message: "There is nothing in this file" });
    await assert.rejects(opened("a.db", random), {
        message: "This SQLite database is encrypted, or it is something else",
    });
    await assert.rejects(opened("a.db", utf8("SQLite format 3\0")), { message: BROKEN });
});

test("a database that is cut off is broken, wherever it ends", async () => {
    const bytes = await unzipped(DEEP);
    for (let end = 100; end < bytes.length; end += 512) {
        await assert.rejects(opened("deep.db", bytes.slice(0, end)), { message: BROKEN });
    }
});

test("a table is broken if something else stands where the number of its first page should be", async () => {
    const shop = await unzipped(SHOP);
    // What the record of the table "stock" has: three texts of five letters, and then a number of one byte.
    const kinds = shop.findIndex((_, at) => [23, 23, 23, 1].every((kind, index) => shop[at + index] === kind));
    assert.notEqual(kinds, -1);
    // This stands for a text of one byte.
    shop[kinds + 3] = 15;
    await assert.rejects(opened("shop.db", shop), { message: BROKEN });
});

test("pages that lead back to themselves are broken, and don't go on without an end", async () => {
    const tree = await unzipped(DEEP);
    const pageOf = (bytes: Bytes, number: number, size: number) =>
        new DataView(bytes.buffer, (number - 1) * size, size);
    // The first page of the table is one that leads to others. The last of them is named in its head.
    const root = Array.from({ length: tree.length / 512 }, (_, at) => at + 1).find(
        (number) => number > 1 && pageOf(tree, number, 512).getUint8(0) === 5,
    );
    assert.ok(root);
    pageOf(tree, root, 512).setUint32(8, root);
    await assert.rejects(opened("deep.db", tree), { message: BROKEN });

    const long = await unzipped(LONG);
    // Pages of a long value begin with the number of the next one.
    for (let number = 6; number < 12; number += 1) pageOf(long, number, 4096).setUint32(0, 6);
    await assert.rejects(opened("long.db", long), { message: BROKEN });
});
