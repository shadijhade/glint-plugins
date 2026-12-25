// Tests how Arrow files are read. Most of them are written by `arrow` in the tests, which follows the format's own
// description.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Cell } from "../data/values.ts";
import { ALL, integer, placesOf, rowsIn, texts, wholes } from "./arrow-columns.ts";
import { arrow, bits, type Column, numbers, type Words } from "./arrow.ts";
import { BROKEN, type Bytes, joined, lowFirst, unzipped, utf8 } from "./bytes.ts";
import { type Fields, int, short, table } from "./flat.ts";
import { opened, readDamaged } from "./open.ts";

const doubles = (values: readonly number[]): Bytes => new Uint8Array(Float64Array.from(values).buffer);
const long = (value: bigint): Bytes => lowFirst(value, 8);
const json = (value: string): Cell => ({ json: value });

/** A type by its number in the format, what else is said of it, one value, what it is called here, and the cell. */
const types: readonly [type: number, about: Fields, value: Bytes, name: string, cell: Cell][] = [
    [2, integer(1), Uint8Array.of(128), "int8", -128n],
    [2, integer(2, false), Uint8Array.of(255, 255), "uint16", 65_535n],
    [2, integer(4), lowFirst(-5, 4), "int32", -5n],
    [2, integer(8), lowFirst(-(2n ** 63n), 8), "int64", -(2n ** 63n)],
    [2, integer(8, false), lowFirst(-1, 8), "uint64", 2n ** 64n - 1n],
    [3, table({ 0: short(0) }), Uint8Array.of(0, 0xc0), "half", -2],
    [3, table({ 0: short(1) }), new Uint8Array(Float32Array.of(0.1).buffer), "float", 0.1],
    [3, table({ 0: short(2) }), doubles([1 / 3]), "double", 1 / 3],
    [6, table(), bits([1]), "bool", true],
    [7, table({ 0: int(38), 1: int(2) }), lowFirst(-5, 16), "decimal(38, 2)", -0.05],
    [7, table({ 0: int(76), 1: int(1), 2: int(256) }), lowFirst(10n ** 70n, 32), "decimal(76, 1)", tenTo(69)],
    [7, table({ 0: int(9), 1: int(2), 2: int(32) }), lowFirst(150, 4), "decimal(9, 2)", { decimal: "1.50" }],
    [8, table({ 0: short(0) }), lowFirst(Date.UTC(2026, 9, 1) / 86_400_000, 4), "date", "2026-10-01"],
    [8, table(), lowFirst(Date.UTC(1969, 11, 31), 8), "date", "1969-12-31"],
    [9, table(), lowFirst(45_296_789, 4), "time (ms)", "12:34:56.789"],
    [9, table({ 0: short(3), 1: int(64) }), lowFirst(1, 8), "time (ns)", "00:00:00.000000001"],
    [10, table({ 0: short(0) }), lowFirst(-1, 8), "timestamp (s)", "1969-12-31 23:59:59"],
    [
        10,
        table({ 0: short(2), 1: "Europe/Oslo" }),
        lowFirst(1_500_000, 8),
        "timestamp (µs, UTC)",
        "1970-01-01 00:00:01.5",
    ],
    [11, table({ 0: short(0) }), lowFirst(14, 4), "interval", "P14M"],
    [11, table({ 0: short(1) }), numbers([3, 2500], 4), "interval", "P3DT2.5S"],
    [
        11,
        table({ 0: short(2) }),
        joined([lowFirst(1, 4), lowFirst(2, 4), lowFirst(-500_000_000, 8)]),
        "interval",
        "P1M2DT-0.5S",
    ],
    [15, table({ 0: int(3) }), Uint8Array.of(1, 2, 3), "binary(3)", Uint8Array.of(1, 2, 3)],
    [18, table({ 0: short(3) }), lowFirst(7, 8), "duration (ns)", 7n],
];

function tenTo(power: number): Cell {
    return { decimal: `1${"0".repeat(power)}.0` };
}

test("each type has its values, and a name that people know", async () => {
    const columns = types.map(([type, about, value], at): Column => {
        return { name: `c${at}`, type, about, length: 1, parts: [ALL, value] };
    });
    const { kind, tables } = await opened("a.arrow", arrow([columns]));

    assert.equal(kind, "Arrow");
    assert.deepEqual(
        tables.a.columns,
        types.map(([, , , name], at) => `c${at} ${name}`),
    );
    assert.deepEqual(tables.a.rows, [types.map(([, , , , cell]) => cell)]);
});

test("a type that somebody has added is what it is made of, but for UUIDs", async () => {
    const bytes = Uint8Array.from({ length: 16 }, (_, at) => at);
    const about = table({ 0: int(16) });
    const { tables } = await opened(
        "a.arrow",
        arrow([
            [
                { name: "uuid", type: 15, about, added: "arrow.uuid", length: 1, parts: [ALL, bytes] },
                { name: "own", type: 15, about, added: "somebody.own", length: 1, parts: [ALL, bytes] },
            ],
        ]),
    );
    assert.deepEqual(tables.a.columns, ["uuid uuid", "own binary(16)"]);
    assert.deepEqual(tables.a.rows, [["00010203-0405-0607-0809-0a0b0c0d0e0f", bytes]]);
});

test("values that aren't there are nothing, whatever stands in their place", async () => {
    const gaps = { length: 3, gaps: 1 };
    const rows = await rowsIn([
        { type: 2, about: integer(4), ...gaps, parts: [bits([1, 0, 1]), numbers([1, 99, 3], 4)] },
        { type: 5, ...gaps, parts: [bits([0, 1, 1]), placesOf(["", "ä", "€"]), utf8("ä€")] },
        { type: 1, length: 3, parts: [] },
        // A part for the gaps can be there without any.
        { type: 6, length: 3, parts: [bits([0, 0, 0]), bits([1, 0, 1])] },
        { type: 8, ...gaps, parts: [bits([1, 0, 1]), joined([0n, -(2n ** 63n), 86_400_000n].map(long))] },
    ]);
    assert.deepEqual(rows, [
        [1n, null, null, true, "1970-01-01"],
        [null, "ä", null, false, null],
        [3n, "€", null, true, "1970-01-02"],
    ]);
});

test("texts and bytes are read with long places and as views, too", async () => {
    const long = "a text of more than twelve letters";
    /** A view has the length, and then the text itself or its first letters, the number of a part and a place there. */
    const near = joined([lowFirst(5, 4), utf8("short"), new Uint8Array(7)]);
    const far = joined([lowFirst(long.length, 4), utf8(long.slice(0, 4)), lowFirst(1, 4), lowFirst(3, 4)]);
    const views = [ALL, joined([near, far]), utf8("not here"), utf8(`---${long}`)];
    const { tables } = await opened(
        "a.arrow",
        arrow([
            [
                { name: "far", type: 20, length: 2, parts: [ALL, numbers([0, 1, 3], 8), utf8("abb")] },
                { name: "bytes", type: 19, length: 2, parts: [ALL, numbers([0, 1, 3], 8), Uint8Array.of(1, 2, 3)] },
                { name: "seen", type: 24, length: 2, parts: views, more: 2 },
            ],
        ]),
    );
    assert.deepEqual(tables.a.columns, ["far string", "bytes binary", "seen string"]);
    assert.deepEqual(tables.a.rows, [
        ["a", Uint8Array.of(1), "short"],
        ["bb", Uint8Array.of(2, 3), long],
    ]);
});

test("a dictionary can grow from batch to batch, and in a stream another one can take its place", async () => {
    const cities = (places: readonly number[]): Column => ({
        name: "city",
        type: 5,
        dictionary: 3,
        length: places.length,
        parts: [ALL, numbers(places, 4)],
    });
    const words = (values: readonly string[], isMore = false): Words => ({ id: 3, isMore, values: texts("", values) });
    const batches = [[cities([1, 0])], [cities([2, 1])]];

    const grown = { words: [[words(["Oslo", "Rome"])], [words(["Bern"], true)]] };
    for (const isStream of [false, true]) {
        const { tables } = await opened("a.arrow", arrow(batches, { ...grown, isStream }));
        assert.deepEqual(tables.a, { columns: ["city string"], rows: [["Rome"], ["Oslo"], ["Bern"], ["Rome"]] });
    }
    const changed = { words: [[words(["Oslo", "Rome"])], [words(["Bern", "Kyiv", "Lima"])]], isStream: true };
    const { kind, tables } = await opened("a.arrow", arrow(batches, changed));
    assert.equal(kind, "Arrow stream");
    assert.deepEqual(tables.a.rows, [["Rome"], ["Oslo"], ["Lima"], ["Kyiv"]]);
});

test("a place that the dictionary doesn't have is broken, unless no value is there", async () => {
    const words = [[{ id: 3, values: texts("", ["Oslo", "Rome"]) }]];
    const cityAt = (place: number, isThere: boolean): Column => ({
        type: 5,
        dictionary: 3,
        length: 1,
        gaps: isThere ? 0 : 1,
        parts: [bits([isThere]), numbers([place], 4)],
    });
    for (const place of [-1, 2]) {
        await assert.rejects(rowsIn([cityAt(place, true)], { words }), { message: BROKEN });
        assert.deepEqual(await rowsIn([cityAt(place, false)], { words }), [[null]]);
    }
});

test("files and streams from before 2019 are read, whose messages have no mark", async () => {
    for (const isStream of [false, true]) {
        const columns = [wholes("a", [1, 2])];
        assert.deepEqual(await rowsIn(columns, { isOld: true, isStream }), [[1n], [2n]]);
    }
});

/*
Three rows by apache-arrow 21.2.0 for JavaScript, packed with gzip: `tableToIPC` of a table with the columns
id: Int32, city: Dictionary<Utf8, Int32>, price: Float64, day: DateDay, tags: List<Utf8>
*/
const FILE = `
H4sIAAAAAAAC/61UPU4CQRT+BhaZ4CoT3ejGUHgAC+3slMSCwgRCIwWFCEQ3kUCEhhtYWngAj0HJCaw8gKU3kMoxM/tmmR0wQfElu2933ps333zvp1yv
V69OACmlnAAIEIuPEg6wiwAefAAhUpIRWnng2AHXOvbJJy4FhPC1rUBxK2qjFSSLn0U4mls25sQx4ll+1eF9v97vddW9Hpl9rz0EKELQvQZsDkfoGIu4
PxysW7/AfU665qxfO/YX0obniWOfuXywtL3C0vYGS+NqOPY7tsjrxpKcZC3O//Lv5snkzvjl8D/CVqip1WV25tC/Ns7P2nJe15GM9bh90bqJtap/k3cf
AbZ15XNd+2rtiDrnkvabepg69Wjiv9P3ExFu9Q+43u3RO+asxuI9zwA6tP72JSX1I6P4/gXZRq3boTnLows4vrmAbNGo20vqW0rZlFIeW/6kuSC+O62x
XnglTpqLsbMlwj14iNpdqzM4NnR/KIYFSuAoYh8hPAjN4+l8diY4Q8LZjkbj+YzyaE4FydwUqbkJTGN87FDb1BmbehKrDArrHNKZkPIedUwe1PzKm1zq
OMqhrGf9N46KcNDyBQAA
`;
const STREAM = `
H4sIAAAAAAAC/61UTU7CQBT+pi1lglUabbQxLDiCS3e6cMFO4ooFCxGINpFAhA038AAewGOw5ASuPIBLbyArnpnp698UExQfoR+d7/XN9743hYhoKYAA
SdTg4wBVSNTiBeFrcCAhGdUVqABoC+ADwAuAAa+/r4m4nghj9K6Ym/Xup5rge1AptxIwF82Go0RVh4i6RHSWy2eUSp+t9u/N9cIbESnslmvbDdY9eYr6
w7RnFxIuXP3bgo8GJOo4QQgHPlT9c6QepTpD1tmPZvOkkqM/gEQAyV6p56vIYhnrE03NqT32cKSrezrX6M8KtSogGnDD8CD1hOK8ZmwjLbJn4aGBU13V
gQcgRCGsbKaHqc6woLOGUO/j6HOg6rZYRxI2fg7fQJnjhFEn8y7Lu54+jm/Go6Hq61nk+zpGgDp87msiMjm+rlHW/Wlo3f+F7kvGtrF+a/CvjInPC4Nf
mX6IIt8SRb4jiro6Bv8gyr66G2Zi5zz/y705p2R2SV4F/xNiizO1fawuDPt31vnV3uzrLmHlvuZ70buLkfi/7Bscp4WOqAUAAA==
`;

test("files and streams that another program wrote are read", async () => {
    for (const [kind, packed] of [
        ["Arrow", FILE],
        ["Arrow stream", STREAM],
    ]) {
        const { tables, ...about } = await opened("cities.arrow", await unzipped(packed));
        assert.deepEqual(about, { kind, facts: {}, notes: [] });
        assert.deepEqual(tables.cities, {
            columns: ["id int32", "city string", "price double", "day date", "tags list<string>"],
            rows: [
                [1n, "Oslo", 1.5, "2026-10-01", json('["a","b"]')],
                [2n, null, 2, null, json("[]")],
                [3n, "Rome", null, "1970-01-01", null],
            ],
        });
    }
});

test("a file that can't be read here says why", async () => {
    const columns = [wholes("a", [1])];
    await assert.rejects(opened("a.arrow", arrow([columns], { isHighFirst: true })), {
        message: "Its numbers are written for another kind of processor, and can't be read here",
    });
    await assert.rejects(opened("a.feather", utf8("FEA1 and what follows")), {
        message: "It is a Feather file of the first version, which can't be read here",
    });
    await assert.rejects(opened("a.arrow", arrow([[{ type: 99, length: 1, parts: [] }]])), {
        message: "One of its columns has a type that isn't known here",
    });
    const file = arrow([columns]);
    for (let end = 1; end < file.length; end += 1) {
        await assert.rejects(opened("a.arrow", file.slice(0, end)), { message: BROKEN });
    }
});

test("whatever byte is wrong, the file is read or refused with a sentence", async () => {
    const items = wholes("item", [1, 2, 3]);
    const columns: Column[] = [
        { name: "list", type: 12, length: 2, gaps: 1, parts: [bits([1, 0]), numbers([0, 1, 3], 4)], fields: [items] },
        texts("text", ["one", "two"]),
        { name: "city", type: 5, dictionary: 3, length: 2, parts: [ALL, numbers([0, 1], 4)] },
        { name: "seen", type: 24, length: 2, parts: [ALL, new Uint8Array(32), utf8("there")], more: 1 },
    ];
    const words = [[{ id: 3, values: texts("", ["Oslo", "Rome"]) }]];
    await readDamaged("a.arrow", arrow([columns], { words }));
});
