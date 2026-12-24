// Tests how Parquet files are read. Most of them are written by `parquet` in the tests, which follows the format's own
// description. The examples of single encodings are those that stand there.

import assert from "node:assert/strict";
import { test } from "node:test";
import { utf8From } from "../data/bytes.ts";
import type { Cell } from "../data/values.ts";
import { openSource } from "../readers/open.ts";
import { byBeginnings, byLengths, deltasOf } from "../readers/parquet/deltas.ts";
import { runsOf } from "../readers/parquet/runs.ts";
import { BROKEN, type Bytes, fromBase64, groups, gzipped, highFirst, joined, lowFirst, packed, utf8 } from "./bytes.ts";
import { counted, opened, piecesIn, readDamaged, rowsOf, sumOf, withFile } from "./open.ts";
import type { Raw } from "./parquet-values.ts";
import { CODEC, type Field, flag, LIST, parquet, struct, TEXT, TYPE, type Value, WAY } from "./parquet.ts";

const { int32, int64, bytes, fixed } = TYPE;

/** Units of time as newer files name them. */
const [MILLIS, MICROS, NANOS] = [1, 2, 3].map((unit) => struct({ [unit]: struct({}) }));
const digits = (behindPoint: number, all: number) => ({ converted: 5, digits: [all, behindPoint] as const });
const integer = (bits: number, isSigned: boolean) =>
    struct({ 10: struct({ 1: { type: 3, bytes: Uint8Array.of(bits) }, 2: flag(isSigned) }) });

/**
 * A type: how the file describes it, a value as it stands there, what the type is called here, and the value as a cell.
 */
const types: readonly [Omit<Field, "name">, Raw, string, Cell][] = [
    [{ kind: TYPE.boolean }, true, "bool", true],
    [{ kind: int32 }, -5, "int32", -5n],
    [{ kind: int64 }, -(2n ** 63n), "int64", -(2n ** 63n)],
    [{ kind: int32, converted: 15 }, -128, "int8", -128n],
    [{ kind: int32, converted: 12 }, 65_535, "uint16", 65_535n],
    [{ kind: int64, converted: 14 }, -1, "uint64", 2n ** 64n - 1n],
    [{ kind: int32, logical: integer(32, false) }, -1, "uint32", 2n ** 32n - 1n],
    [{ kind: TYPE.float }, 0.1, "float", 0.1],
    [{ kind: TYPE.double }, 1 / 3, "double", 1 / 3],
    [{ kind: TYPE.double }, NaN, "double", null],
    [{ kind: fixed, length: 2, logical: struct({ 15: struct({}) }) }, Uint8Array.of(0, 0xc0), "half", -2],
    [TEXT, "ä€😀", "string", "ä€😀"],
    [{ kind: bytes, logical: struct({ 4: struct({}) }) }, "red", "enum", "red"],
    [{ kind: bytes, converted: 19 }, '{"a":1}', "json", '{"a":1}'],
    [{ kind: bytes }, Uint8Array.of(0, 255), "binary", Uint8Array.of(0, 255)],
    [{ kind: fixed, length: 3 }, Uint8Array.of(1, 2, 3), "binary(3)", Uint8Array.of(1, 2, 3)],
    [
        { kind: fixed, length: 16, logical: struct({ 14: struct({}) }) },
        Uint8Array.from({ length: 16 }, (_, at) => at),
        "uuid",
        "00010203-0405-0607-0809-0a0b0c0d0e0f",
    ],
    [{ kind: int32, ...digits(2, 9) }, -5, "decimal(9, 2)", -0.05],
    // A number of the processor has only 17 digits, so these stay as they are written.
    [
        { kind: fixed, length: 16, ...digits(10, 38) },
        highFirst(-12345678901234567890123456789n, 16),
        "decimal(38, 10)",
        { decimal: "-1234567890123456789.0123456789" },
    ],
    [{ kind: int64, ...digits(2, 18) }, 150, "decimal(18, 2)", { decimal: "1.50" }],
    [{ kind: int32, converted: 6 }, Date.UTC(2026, 9, 1) / 86_400_000, "date", "2026-10-01"],
    [{ kind: int32, converted: 6 }, -719_162, "date", "0001-01-01"],
    [{ kind: int32, converted: 7 }, 45_296_789, "time (ms)", "12:34:56.789"],
    [
        { kind: int64, logical: struct({ 7: struct({ 1: flag(false), 2: NANOS }) }) },
        1,
        "time (ns)",
        "00:00:00.000000001",
    ],
    [{ kind: int64, converted: 9 }, Date.UTC(2026, 9, 1, 12), "timestamp (ms, UTC)", "2026-10-01 12:00:00"],
    [
        { kind: int64, logical: struct({ 8: struct({ 1: flag(true), 2: MILLIS }) }) },
        1500,
        "timestamp (ms, UTC)",
        "1970-01-01 00:00:01.5",
    ],
    [
        { kind: int64, logical: struct({ 8: struct({ 1: flag(false), 2: MICROS }) }) },
        -1,
        "timestamp (µs)",
        "1969-12-31 23:59:59.999999",
    ],
    // Nanoseconds of the day, and a number for the day of which 2,440,588 is the first one of 1970.
    [
        { kind: TYPE.int96 },
        joined([lowFirst(5, 8), lowFirst(2_440_589, 4)]),
        "timestamp (ns)",
        "1970-01-02 00:00:00.000000005",
    ],
    [
        { kind: fixed, length: 12, converted: 21 },
        joined([lowFirst(14, 4), lowFirst(3, 4), lowFirst(2500, 4)]),
        "interval",
        "P14M3DT2.5S",
    ],
];

test("each type has its values, and a name that people know", async () => {
    const fields = types.map(([about], at): Field => ({ name: `c${at}`, ...about }));
    const row = Object.fromEntries(types.map(([, raw], at) => [`c${at}`, raw]));
    const { kind, facts, tables } = await opened("a.parquet", await parquet(fields, [row]));

    assert.equal(kind, "Parquet");
    assert.deepEqual(facts, { "Groups of rows": 1, "Written by": "a test" });
    assert.deepEqual(
        tables.a.columns,
        types.map(([, , type], at) => `c${at} ${type}`),
    );
    assert.deepEqual(tables.a.rows, [types.map(([, , , cell]) => cell)]);
});

/** Values that go up and down and are short and long, and each way in which a column can have them. */
const ways: readonly [name: string, about: Omit<Field, "name">, ways: number[], of: (n: number) => Raw][] = [
    ["yes", { kind: TYPE.boolean }, [WAY.plain, WAY.runs], (n) => n % 3 === 0 || (n > 100 && n < 150)],
    ["small", { kind: int32 }, [WAY.plain, WAY.deltas, WAY.split], (n) => (n % 2 ? -1 : 1) * n ** (n % 4)],
    ["large", { kind: int64 }, [WAY.plain, WAY.deltas, WAY.split], (n) => (n % 2 ? -3n : 1n) ** BigInt(n % 40)],
    ["real", { kind: TYPE.double }, [WAY.plain, WAY.split], (n) => n / 7],
    ["text", TEXT, [WAY.plain, WAY.lengths, WAY.beginnings], (n) => "abcabcabc".slice(n % 5) + "x".repeat(n % 9)],
    ["three", { kind: fixed, length: 3 }, [WAY.plain, WAY.beginnings, WAY.split], (n) => Uint8Array.of(n, 1, n % 7)],
];

test("values are the same in whatever way a file writes them", async () => {
    const columns = ways.flatMap(([name, about, all, of]) =>
        all.map((way) => ({ field: { name: `${name} ${way}`, often: "optional", way, ...about } as const, of })),
    );
    /** Every fifth row has nothing in it, and so does everything between two of them. */
    const isEmpty = (n: number) => n % 5 === 0 || (n > 200 && n < 230);
    const numbers = Array.from({ length: 300 }, (_, n) => n);
    const rows = numbers.map((n) =>
        Object.fromEntries(columns.map(({ field, of }) => [field.name, isEmpty(n) ? null : of(n)])),
    );
    const cells = numbers.map((n) =>
        columns.map(({ field, of }): Cell => {
            const raw = isEmpty(n) ? null : of(n);
            return typeof raw === "number" && field.kind !== TYPE.double ? BigInt(raw) : raw;
        }),
    );
    for (const isNew of [false, true]) {
        for (const hasDictionary of [false, true]) {
            const options = { isNew, hasDictionary, rowsInPage: 40, rowsInGroup: 120 };
            const file = await parquet(
                columns.map(({ field }) => field),
                rows,
                options,
            );
            const { tables } = await opened("a.parquet", file);
            assert.deepEqual(tables.a.rows, cells, JSON.stringify(options));
        }
    }
});

test("numbers with few bits are read as in the example of the format", () => {
    // The numbers 0 to 7 with three bits each, in one group of eight.
    const different = runsOf(Uint8Array.of(0b11, 0b10001000, 0b11000110, 0b11111010), 3);
    assert.deepEqual([...Array.from(different(5)), ...Array.from(different(3))], [0, 1, 2, 3, 4, 5, 6, 7]);

    const repeated = runsOf(Uint8Array.of(200, 1, 0x34, 0x12), 13);
    assert.deepEqual(Array.from(repeated(100)), Array(100).fill(0x1234));
});

/** A block of eight differences: the number before it, the least of them, and by how much each of them is greater. */
function deltas(first: number, least: number, above: number[], width: number): Bytes {
    const signed = (number: number) => (number < 0 ? -number * 2 - 1 : number * 2);
    const head = [8, 1, above.length + 1, signed(first), signed(least), width];
    return joined([head, packed([...above, ...Array(8 - above.length).fill(0)], width)]);
}

test("differences are read as in the examples of the format", () => {
    const even = deltas(1, 1, [0, 0, 0, 0], 0);
    const { take, end } = deltasOf(even, 0, 64);
    assert.deepEqual([...Array.from(take(2)), ...Array.from(take(3)), end], [1n, 2n, 3n, 4n, 5n, even.length]);

    const uneven = deltas(7, -2, [0, 0, 0, 3, 3, 3, 3], 2);
    assert.deepEqual(deltasOf(uneven, 0, 64).take(8), [7n, 5n, 3n, 1n, 2n, 3n, 4n, 5n]);
});

test("texts by their lengths and by their beginnings are read as in the examples of the format", () => {
    // The lengths are 5, 5, 6 and 6.
    const lengths = joined([deltas(5, 0, [0, 1, 0], 1), utf8("HelloWorldFoobarABCDEF")]);
    assert.deepEqual(Array.from(byLengths(lengths)(4), utf8From), ["Hello", "World", "Foobar", "ABCDEF"]);

    // So many letters are those of the text before: 0, 2, 0 and 3. The others have the lengths 4, 2, 6 and 5.
    const kept = deltas(0, -2, [4, 0, 5], 3);
    const endings = joined([deltas(4, -2, [0, 6, 1], 3), utf8("axislebabbleyhood")]);
    const texts = byBeginnings(joined([kept, endings]))(4);
    assert.deepEqual(Array.from(texts, utf8From), ["axis", "axle", "babble", "babyhood"]);
});

/** The least that a program can do to pack something: it says that all bytes are as they were. */
const packers: readonly [codec: number, pack: (bytes: Bytes) => Bytes | Promise<Bytes>][] = [
    [CODEC.snappy, (all) => joined([groups(all.length), [61 << 2], lowFirst(all.length - 1, 2), all])],
    [CODEC.gzip, gzipped],
    [CODEC.lz4, (all) => lz4(all)],
    [CODEC.hadoop, (all) => joined([highFirst(all.length, 4), highFirst(lz4(all).length, 4), lz4(all)])],
    [
        CODEC.zstd,
        (all) =>
            joined([
                [0x28, 0xb5, 0x2f, 0xfd, 0xa0],
                lowFirst(all.length, 4),
                // The last block, and not packed.
                lowFirst(all.length * 8 + 1, 3),
                all,
            ]),
    ],
];
const lz4 = (all: Bytes): Bytes => {
    const more = all.length - 15;
    return joined([[0xf0], Array(Math.floor(more / 255)).fill(255), [more % 255], all]);
};

test("pages are unpacked in the way that the file names for them", async () => {
    const fields = [{ name: "text", often: "optional", ...TEXT } as const];
    const rows = Array.from({ length: 50 }, (_, n) => ({ text: n % 9 ? `row ${n}` : null }));
    for (const [codec, pack] of packers) {
        for (const isNew of [false, true]) {
            const { tables } = await opened("a.parquet", await parquet(fields, rows, { codec, pack, isNew }));
            assert.deepEqual(
                tables.a.rows,
                rows.map(({ text }) => [text]),
                `Codec ${codec}`,
            );
        }
    }
});

test("the head of a page can have a long text in it", async () => {
    const text: Field = { name: "text", ...TEXT, ends: [utf8("first"), utf8("second".repeat(200_000))] };
    const rows = [{ text: "first" }, { text: "second" }];
    for (const isNew of [false, true]) {
        const { tables } = await opened("a.parquet", await parquet([text], rows, { isNew, rowsInPage: 1 }));
        assert.deepEqual(tables.a.rows, [["first"], ["second"]]);
    }
});

test("Brotli and LZO are named, as they can't be unpacked here", async () => {
    for (const [name, codec] of [
        ["Brotli", CODEC.brotli],
        ["LZO", CODEC.lzo],
    ] as const) {
        const file = await parquet([{ name: "a", kind: int32 }], [{ a: 1 }], { codec });
        await assert.rejects(opened("a.parquet", file), {
            message: `Its values are packed with ${name}, which can't be read here`,
        });
    }
});

test("only the columns that are asked for are read, and nothing for the number of rows", async () => {
    const long = Array.from({ length: 500 }, (_, n) => ({ a: "a".repeat(2000), b: n, c: "c".repeat(2000) }));
    const text = (name: string): Field => ({ name, kind: bytes });
    await withFile(
        "a.parquet",
        await parquet([text("a"), { name: "b", kind: int32 }, text("c")], long),
        async (item) => {
            const { file, readSoFar } = counted(item);
            const { tables } = await openSource(file, { most: Infinity, watch: async () => {} });
            assert.equal(tables[0].count, 500);
            assert.deepEqual((await rowsOf(tables[0], [1])).at(-1), [499n]);
            // The file has two million bytes, and they come in blocks of 256 KB.
            assert.ok(readSoFar() < 800_000, `${readSoFar()} bytes were read`);
        },
    );
});

test("rows with long values come in small pieces, even behind thousands of short ones", async () => {
    const element: Field = { name: "element", kind: TYPE.bytes };
    const fields: Field[] = [
        { name: "text", kind: TYPE.bytes, often: "optional" },
        { name: "list", ...LIST, parts: [{ name: "list", often: "repeated", parts: [element] }] },
    ];
    const long = "a".repeat(2 ** 20);
    const rows = Array.from({ length: 3010 }, (_, row): Record<string, Value> => {
        return row < 3000 ? { text: null, list: { list: [] } } : { text: long, list: { list: [{ element: long }] } };
    });
    for (const field of fields) {
        const pieces = await piecesIn("a.parquet", await parquet([field], rows, { rowsInPage: 2 }));
        assert.equal(sumOf(pieces), rows.length);
        // The second piece has the other short ones, and at most four megabytes of the long ones.
        const [first, second, ...others] = pieces;
        assert.equal(first, 2048);
        assert.ok(second <= 956 && others.every((length) => length <= 4), pieces.join());
    }
});

test("a table without rows has its columns", async () => {
    const { tables } = await opened("a.parquet", await parquet([{ name: "a", kind: int32 }], []));
    assert.deepEqual(tables, { a: { columns: ["a int32"], rows: [] } });
});

test("texts that a file doesn't call so are known by the least and the greatest, and by who wrote them", async () => {
    const price: Field = { name: "price", kind: bytes, ...digits(2, 9) };
    const fields: Field[] = [
        { name: "id", kind: int32 },
        { name: "in", parts: [{ name: "city", kind: bytes, ends: [utf8("Bern"), utf8("Zürich")] }, price] },
        { name: "key", kind: bytes, ends: [Uint8Array.of(0, 65), utf8("z")] },
        { name: "hash", kind: bytes, ends: [utf8("A"), Uint8Array.of(255)] },
        { name: "other", kind: bytes },
    ];
    const row = { id: 1, in: { city: "Oslo", price: Uint8Array.of(1, 0) }, key: "a", hash: "b", other: "c" };
    const tableBy = async (writer: string) =>
        (await opened("a.parquet", await parquet(fields, [row], { writer }))).tables.a;

    const [place, json] = ["in struct<city: string, price: decimal(9, 2)>", { json: '{"city":"Oslo","price":2.56}' }];
    assert.deepEqual(await tableBy("a test"), {
        columns: ["id int32", place, "key binary", "hash binary", "other binary"],
        rows: [[1n, json, utf8("a"), utf8("b"), utf8("c")]],
    });
    assert.deepEqual(await tableBy("impala version 4.1"), {
        columns: ["id int32", place, "key string", "hash string", "other string"],
        rows: [[1n, json, "a", "b", "c"]],
    });
});

/** A row by arrow2, a library for Rust. One byte of the text is no letter. */
const ARROW2 = fromBase64(`
UEFSMRUGFRYVFlwVAhUAFQIVABUEFQASHDYAKAVoZf9sbxgFaGX/bG8AAAADAQUAAABoZf9sbyZuHBUMGSUGABkYAmMxFQAWAhZmFmYmCDw2ACgF
aGX/bG8YBWhl/2xvAAAAFQQZLEgEcm9vdBUCABUMJQIYAmMxJQBMHAAAABYCGRwZHCZuHBUMGSUGABkYAmMxFQAWAhZmFmYmCDw2ACgFaGX/bG8Y
BWhl/2xvAAAAFmYWAgAoLEFycm93MiAtIE5hdGl2ZSBSdXN0IGltcGxlbWVudGF0aW9uIG9mIEFycm93AIIAAABQQVIx
`);

test("a file that another program wrote is read, and a letter that is none is replaced", async () => {
    const { facts, tables } = await opened("rows.parquet", ARROW2);
    assert.equal(facts["Written by"], "Arrow2 - Native Rust implementation of Arrow");
    assert.deepEqual(tables, { rows: { columns: ["c1 string"], rows: [["he\ufffdlo"]] } });
});

test("a file that is encrypted, cut off or no Parquet says so", async () => {
    const encrypted = joined([utf8("PARE"), new Uint8Array(20), lowFirst(20, 4), utf8("PARE")]);
    await assert.rejects(opened("a.parquet", encrypted), {
        message: "It is encrypted, so nothing in it can be read without its key",
    });
    await assert.rejects(opened("a.parquet", utf8("a,b\n1,2")), { message: "This is no Parquet file" });
    for (let end = 4; end < ARROW2.length; end += 1) {
        await assert.rejects(opened("a.parquet", ARROW2.slice(0, end)), { message: BROKEN });
    }
});

test("whatever byte is wrong, the file is read or refused with a sentence", async () => {
    const fields: Field[] = [
        { name: "a", often: "optional", way: WAY.deltas, kind: int64 },
        { name: "b", often: "optional", way: WAY.beginnings, ...TEXT },
        { name: "c", ...LIST, parts: [{ name: "list", often: "repeated", kind: int32 }] },
    ];
    const rows = Array.from({ length: 20 }, (_, n) => ({ a: n ? n * n : null, b: `text ${n}`, c: { list: [n, 1] } }));
    for (const hasDictionary of [false, true]) {
        await readDamaged("a.parquet", await parquet(fields, rows, { hasDictionary, isNew: hasDictionary }));
    }
});
