// Tests how tables that are written as texts are read. Nothing in such a file says how it is meant.

import assert from "node:assert/strict";
import { test } from "node:test";
import { texts } from "./arrow-columns.ts";
import { arrow } from "./arrow.ts";
import { utf8 } from "./bytes.ts";
import { opened, openedInParts } from "./open.ts";
import { parquet, TYPE } from "./parquet.ts";

/** The columns and the rows of a table that is written like this. */
async function tableIn(text: string) {
    const { tables } = await opened("a.csv", text);
    return tables.a;
}

test("the types of the columns are found out from their values", async () => {
    const text = `id,name,price,paid,day,at,code
1,Ada,1.5,true,2026-10-01,2026-10-01 12:30,007
2,,-0.25,false,2026-10-02,2026-10-02T08:00:05Z,010
`;
    assert.deepEqual(await opened("orders.csv", text), {
        kind: "CSV",
        facts: { Separator: "Comma", Encoding: "UTF-8" },
        notes: [],
        tables: {
            orders: {
                columns: [
                    "id integer",
                    "name text",
                    "price real",
                    "paid boolean",
                    "day date",
                    "at timestamp",
                    // Without its zeros, it would be another code.
                    "code text",
                ],
                rows: [
                    [1n, "Ada", 1.5, true, "2026-10-01", "2026-10-01 12:30", "007"],
                    [2n, null, -0.25, false, "2026-10-02", "2026-10-02T08:00:05Z", "010"],
                ],
            },
        },
    });
});

test("what stands between the values is found out, or is said in the first line", async () => {
    const text = "a|b\n1|x, y; z\n2|w\n";
    const rows = [
        [1n, "x, y; z"],
        [2n, "w"],
    ];
    for (const [name, separator] of Object.entries({ Comma: ",", Semicolon: ";", Tab: "\t", "Vertical bar": "|" })) {
        const written = text.replaceAll("|", separator).replace("x, y; z", '"x, y; z"');
        const { facts, tables } = await opened("a.csv", written);
        assert.deepEqual([facts.Separator, tables.a.rows], [name, rows]);
    }
    assert.deepEqual((await tableIn("sep=:\r\na:b\r\n1;2:x,y\r\n")).rows, [["1;2", "x,y"]]);
    assert.deepEqual((await tableIn("a, b, c\n1, 2, x y\n3, 4, z\n")).columns, ["a integer", "b integer", "c text"]);
});

test("numbers can have a decimal comma where something else stands between the values", async () => {
    const { columns, rows } = await tableIn("a;b\n1,5;x\n-0,25;y\n3;z\n");
    assert.deepEqual(columns, ["a real", "b text"]);
    assert.deepEqual(rows.slice(0, 2), [
        [1.5, "x"],
        [-0.25, "y"],
    ]);
});

test("quotes keep separators, lines and other quotes together", async () => {
    const { rows } = await tableIn('a,b\n"x, y","say ""hi"""\n"two\nlines",""\n,"  "\n');
    assert.deepEqual(rows, [
        ["x, y", 'say "hi"'],
        // Between quotes, an empty text is something else than nothing.
        ["two\nlines", ""],
        [null, "  "],
    ]);
    const singles = await tableIn("a,b\n'x, y','it''s'\n'z','w'\n");
    assert.deepEqual(singles.rows, [
        ["x, y", "it's"],
        ["z", "w"],
    ]);
    const escaped = await tableIn('a,b\n"say \\"hi\\", you",1\n"x",2\n');
    assert.deepEqual(escaped.rows, [
        ['say "hi", you', 1n],
        ["x", 2n],
    ]);
});

test("a value of several megabytes is read to its end, and one that is far too long is refused", async () => {
    const long = '"a line"\n'.repeat(500_000);
    const { rows } = await tableIn(`id,text\n1,"${long.replaceAll('"', '""')}"\n2,end\n`);
    assert.deepEqual([rows.length, rows[1]], [2, [2n, "end"]]);
    assert.ok(rows[0][1] === long);
    await assert.rejects(tableIn(`id,text\n1,${"a".repeat(2 ** 24 + 2 ** 17)}\n`), {
        message: "A part of the file is too large to be read here",
    });
});

test("a file that ends within a long value in quotes has each line of it as a row", async () => {
    const { rows } = await tableIn(`id,text\n1,"${'""a line""\n'.repeat(100_000)}`);
    assert.equal(rows.length, 100_000);
    assert.deepEqual(rows.slice(0, 2), [
        ["1", '"""a line""'],
        ['""a line""', null],
    ]);
});

test("a quote that nobody has closed is only a quote", async () => {
    const { rows } = await tableIn('size,count\n6" pipe,3\n"12" pipe,4\n7,5\n');
    assert.deepEqual(rows, [
        ['6" pipe', 3n],
        ['"12" pipe', 4n],
        ["7", 5n],
    ]);
});

test("a table without names calls its columns by their numbers, which a note says", async () => {
    const { notes, tables } = await opened("a.csv", "1,Oslo\n2,Rome\n");
    assert.deepEqual(notes, ["The first line has no names, so the columns are called by their numbers"]);
    assert.deepEqual(tables.a.columns, ["column1 integer", "column2 text"]);
    assert.equal(tables.a.rows.length, 2);

    const texts = await tableIn("Oslo,Norway\nRome,Norway\n");
    assert.equal(texts.rows.length, 2, "A name doesn't stand below itself");
    assert.deepEqual((await tableIn("country,2025,2026\nNorway,1,2\n")).columns, [
        "country text",
        "2025 integer",
        "2026 integer",
    ]);
});

test("names that are missing or come twice are made different", async () => {
    assert.deepEqual((await tableIn("a,a,, b \n1,2,3,4\n")).columns, [
        "a integer",
        "a_2 integer",
        "column3 integer",
        "b integer",
    ]);
    // R leaves out the name of the first column.
    assert.deepEqual((await tableIn('"mpg","cyl"\n"Mazda RX4",21.5,6\n"Datsun 710",22.8,4\n')).columns, [
        "column1 text",
        "mpg real",
        "cyl integer",
    ]);
});

test("titles above a table and empty lines are left out, which a note says", async () => {
    const table = "id,city\n1,Oslo\n2,Rome\n";
    for (const above of ["Cities\nof 2026\n\n", "Cities,\n,\n"]) {
        const { notes, tables } = await opened("a.csv", above + table);
        assert.deepEqual(notes, ["2 lines above the table are left out"]);
        assert.deepEqual(tables.a, await tableIn(table));
    }
});

test("words for nothing are nothing between numbers, and stay as they are between texts", async () => {
    const { rows } = await tableIn("number,text\n1,NA\nNA,x\n-,NULL\nNULL,-\n");
    assert.deepEqual(rows, [
        [1n, "NA"],
        [null, "x"],
        [null, "NULL"],
        [null, "-"],
    ]);
});

test("rows can be shorter than the others, or longer", async () => {
    const { rows } = await tableIn("a,b,c\n1,2,x\n4\n5,6,y, z\n7,8,w,\n\n");
    assert.deepEqual(rows, [
        [1n, 2n, "x"],
        [4n, null, null],
        [5n, 6n, "y, z"],
        [7n, 8n, "w"],
    ]);
});

test("lines end as on any system, and the last one can have no end", async () => {
    for (const end of ["\n", "\r\n", "\r"]) {
        assert.deepEqual((await tableIn(["a,b", "1,x", "2,y"].join(end))).rows, [
            [1n, "x"],
            [2n, "y"],
        ]);
    }
});

test("a value that doesn't fit its column stays as it is, however far down it stands", async () => {
    const { columns, rows } = await tableIn(`count\n${"1\n".repeat(600_000)}1.5\nabc\n0012\n`);
    assert.deepEqual(columns, ["count integer"]);
    assert.equal(rows.length, 600_003);
    assert.deepEqual(rows.slice(-4), [[1n], [1.5], ["abc"], ["0012"]]);
});

test("whole numbers of any size keep all their digits", async () => {
    const number = "123456789012345678901234567890";
    assert.deepEqual((await tableIn(`n\n${number}\n-1\n`)).rows, [[BigInt(number)], [-1n]]);
});

test("texts in the encodings of Windows are read, also in the one of the region", async () => {
    const signs = Array.from("name\nZoë\n", (sign) => sign.charCodeAt(0));
    const wide = new Uint8Array(Uint16Array.of(0xfeff, ...signs).buffer);
    const { facts, tables } = await opened("a.csv", wide);
    assert.deepEqual([facts.Encoding, tables.a], ["UTF-16LE", { columns: ["name text"], rows: [["Zoë"]] }]);

    const old = Uint8Array.from(signs);
    assert.deepEqual((await opened("a.csv", old)).tables.a.rows, [["Zoë"]]);
    // The same bytes are other letters in Russia.
    const russian = await opened("a.csv", old, "ru-RU");
    assert.deepEqual([russian.facts.Encoding, russian.tables.a.rows], ["Windows-1251", [["Zoл"]]]);

    const { tables: marked } = await opened("a.csv", "\ufeffname\nZoë\n");
    assert.deepEqual(marked.a.columns, ["name text"]);
});

/** The same table by the module `csv` of Python 3.13, as for Excel, and with single quotes around all. */
const PYTHON =
    'id,note\r\n1,"say ""hi"""\r\n2,"a, b"\r\n3,"two\nlines"\r\n4,\r\n5, spaces \r\n6,""""\r\n7,"5"" x 7"""\r\n';
const PYTHON_SINGLE = "'id';'note'\n'1';'it''s'\n'2';'a; b'\n'3';''\n";

test("tables that another program wrote are read", async () => {
    assert.deepEqual((await tableIn(PYTHON)).rows, [
        [1n, 'say "hi"'],
        [2n, "a, b"],
        [3n, "two\nlines"],
        [4n, null],
        [5n, " spaces "],
        [6n, '"'],
        [7n, '5" x 7"'],
    ]);
    assert.deepEqual((await tableIn(PYTHON_SINGLE)).rows, [
        [1n, "it's"],
        [2n, "a; b"],
        [3n, ""],
    ]);
});

test("the rows are the same, wherever a part of the file ends", async () => {
    const text = 'name,note\r\n"Ada","a ""quoted"" é,\r\nand a second line"\r\n"",😀\r\nBob,\r\n"12" pipe,x';
    const whole = await opened("a.csv", text);
    assert.equal(whole.tables.a.rows.length, 4);
    for (const size of [1, 2, 3, 5, 7, 11]) assert.deepEqual(await openedInParts("a.csv", text, size), whole);
});

test("the first column can be called like a file of another kind begins", async () => {
    for (const name of ["PARENT_ID", "PAR1", "ARROW1", "FEA1"]) {
        const table = { columns: [`${name} integer`, "note text"], rows: [[1n, "é"]] };
        assert.deepEqual(await tableIn(`${name},note\n1,é\n`), table);
        assert.deepEqual((await opened("a.tsv", `${name}\tnote\r\n1\té`)).tables.a, table);
    }
});

test("a file of another kind is opened as what it is, even if it is called a CSV file", async () => {
    const file = await parquet([{ name: "id", kind: TYPE.int32 }], [{ id: 7 }]);
    const { kind, tables } = await opened("a.csv", file);
    assert.deepEqual([kind, tables.a.rows], ["Parquet", [[7n]]]);
    assert.equal((await opened("a.csv", arrow([[texts("name", ["Ada"])]]))).kind, "Arrow");
    assert.equal((await opened("a.csv", arrow([[texts("name", ["Ada"])]], { isStream: true }))).kind, "Arrow stream");
});

test("a file without a table says so", async () => {
    await assert.rejects(opened("a.csv", ""), { message: "There is nothing in this file" });
    await assert.rejects(opened("a.csv", "\n\n"), { message: "There are no tables in it" });
    const picture = Uint8Array.from({ length: 300 }, (_, at) => at * 7);
    await assert.rejects(opened("a.csv", picture), { message: "This is no text, so there is no table in it" });

    assert.deepEqual(await tableIn("a,b\n"), { columns: ["a text", "b text"], rows: [] });
    assert.deepEqual((await opened("a.csv", utf8("a\n1\n"))).tables.a.rows, [[1n]]);
});
