// Tests what printf makes of values, and how texts are found by a pattern or by a path in JSON. Unless it is said, all
// expected values are those of SQLite 3.50.4, by the module `sqlite3` of Python 3.13, which was asked for the same
// `quote(…)`.

import assert from "node:assert/strict";
import { test } from "node:test";
import { answer, assertValues } from "./shop.ts";

test("printf takes a width and a number of digits from the values, too", () =>
    assertValues({
        "printf('%*d|%-*d|%0*d|', 5, 42, 5, 42, 5, 42)": "'   42|42   |00042|'",
        "printf('%*s|%-*s|', -5, 'ab', -5, 'ab')": "'ab   |ab   |'",
        "printf('%.*f %.*f', 1, 3.14, -1, 3.14)": "'3.1 3.1'",
        "printf('%.*e %.*g', -2, 1234.5, -3, 1234.5)": "'1.23e+03 1.23e+03'",
        "printf('%.*s %.*s', 2, 'hello', -2, 'hello')": "'he he'",
        "printf('%.*d', -5, -42)": "'-00042'",
        "printf('%*.*f|', -8, -2, 3.14159)": "'3.14    |'",
        "printf('%.*f', NULL, 3.14)": "'3'",
    }));

test("printf writes as many digits as a place wants, and a character so often", () =>
    assertValues({
        "printf('%.4d %.4u %.4x %.4o', 42, 42, 42, 42)": "'0042 0042 002a 0052'",
        "printf('%.f %.e %.s|', 3.7, 3.7, 'abc')": "'4 4e+00 |'",
        "printf('%.2147483647s|%.*s|', 'abc', 99999999999, 'abc')": "'abc|abc|'",
        "printf('%.*c|%.3c|%c|', 5, '*', 'äb', 'ab')": "'*****|äää|a|'",
        "printf('%6.3c|%-6.3c|', '-', '-')": "'   ---|---   |'",
    }));

test("a text that would be too long for the memory is refused with a sentence", async () => {
    const million = "(SELECT printf('%16000000s', '') AS x)";
    for (const question of [
        "SELECT printf('%*d', 1000000000, 5)",
        "SELECT printf('%-1000000000s', 'a')",
        "SELECT printf('%.*f', -1000000000, 1e25)",
        "SELECT printf('%.*c', -9223372036854775808, 'a')",
        `SELECT length(${Array(40).fill("x").join(" || ")}) FROM ${million}`,
    ]) {
        await assert.rejects(answer(question), {
            name: "Error",
            message: "There isn't enough memory for so much at once. Ask with SQL for fewer rows or columns",
        });
    }
});

test("LIKE takes the pattern and the character of ESCAPE that a row has", async () => {
    const values = "('a%b', '!'), ('a%b', '?'), ('a!xb', '?'), ('a%b', NULL), ('a%b', '!')";
    const { rows } = await answer(`SELECT column1 LIKE 'a!%b' ESCAPE column2 FROM (VALUES ${values})`);
    assert.deepEqual(rows, [[1n], [0n], [1n], [null], [1n]]);
    await assertValues({
        "'abc' LIKE 'abc' ESCAPE NULL": "NULL",
        "'abc' NOT LIKE 'abc' ESCAPE NULL": "NULL",
        "like('a!%', 'a%', '!')": "1",
    });
});

test("a name between quotes in a path is written as in JSON", () =>
    assertValues({
        [String.raw`json_extract('{"5\" disk": 42}', '$."5\" disk"')`]: "42",
        [String.raw`json_extract('{"C:\\new": {"é": 42}}', '$."C:\\new"."\u00e9"')`]: "42",
        [String.raw`'{"a\nb": [1, 2]}' -> '$."a\nb"'`]: "'[1,2]'",
        [String.raw`json_extract('{"a\\\\b": 2, "a\\b": 1}', '$."a\\b"')`]: "1",
    }));

test("a \\ in such a name can also stand for itself, which SQLite doesn't know", () =>
    assertValues({
        [String.raw`json_extract('{"C:\\Users": 42}', '$."C:\Users"')`]: "42",
        [String.raw`json_extract('{"C:\\new": 42}', '$."C:\new"')`]: "42",
    }));

test("behind the last element of a list in JSON is nothing", () =>
    assertValues({
        "json_extract('[10, 20]', '$[#-1]')": "20",
        "json_extract('[10, 20]', '$[#-0]')": "NULL",
        "json_extract('[10, 20]', '$[#]')": "NULL",
        "json_extract('[10, 20]', '$[2]')": "NULL",
        "json_extract('[10, 20]', '$[#-3]')": "NULL",
        "json_type('[10, 20]', '$[#-0]')": "NULL",
    }));
