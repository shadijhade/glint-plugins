// Tests what expressions give in questions. All expected values are those of SQLite 3.50.4, by the module `sqlite3` of
// Python 3.13, which was asked for the same `quote(…)`.

import assert from "node:assert/strict";
import { test } from "node:test";
import { answer } from "./shop.ts";

/** Compares expressions with their values as SQL writes them: 1, 1.0, 'text', X'00' or NULL. */
async function assertValues(expected: Record<string, string>): Promise<void> {
    const expressions = Object.keys(expected);
    const [row] = (await answer(`SELECT ${expressions.map((one) => `quote(${one})`).join(", ")}`)).rows;
    assert.deepEqual(Object.fromEntries(expressions.map((expression, at) => [expression, row[at]])), expected);
}

test("whole numbers divide without decimals, and those that are too large become real", () =>
    assertValues({
        "7 / 2": "3",
        "-7 / 2": "-3",
        "7 / 2.0": "3.5",
        "7 % 3": "1",
        "-7 % 3": "-1",
        "7.9 % 3": "1.0",
        "1 / 0": "NULL",
        "1 % 0": "NULL",
        "(9223372036854775807 + 1) || ''": "'9.22337203685478e+18'",
        "(9223372036854775807 * 2) || ''": "'1.84467440737096e+19'",
        "9223372036854775808 || ''": "'9.22337203685478e+18'",
        "-9223372036854775808": "-9223372036854775808",
        "(-9223372036854775808 / -1) || ''": "'9.22337203685478e+18'",
        "0.1 + 0.2 = 0.3": "0",
        "1e3": "1000.0",
        "-9e999": "-9.0e+999",
        ".5 + 1.": "1.5",
        "0x1F": "31",
        "1_000": "1000",
        "- - 3": "3",
        "2 + 3 * 4 - 1": "13",
        "(2 + 3) * 4": "20",
    }));

test("bits are counted as in whole numbers of 64 bits", () =>
    assertValues({
        "6 & 3": "2",
        "6 | 3": "7",
        "~5": "-6",
        "1 << 4": "16",
        "1 << 63": "-9223372036854775808",
        "1 << 64": "0",
        "-16 >> 2": "-4",
        "-16 >> 100": "-1",
        "16 >> -1": "32",
    }));

test("texts are the numbers at their beginning where a number is needed, and the other way round", () =>
    assertValues({
        "'12abc' + 1": "13",
        "'abc' + 1": "1",
        "' 1.5 ' * 2": "3.0",
        "'1e2' + 0": "100.0",
        "-'5'": "-5",
        "+'5'": "'5'",
        "1 || 2": "'12'",
        "1.0 || ''": "'1.0'",
        "1e100 || ''": "'1.0e+100'",
        "(0.1 + 0.2) || ''": "'0.3'",
        "x'4142' || 'c'": "'ABc'",
        "'a' || NULL": "NULL",
    }));

test("nothing is neither equal to something nor different from it", () =>
    assertValues({
        "NULL = NULL": "NULL",
        "NULL <> 1": "NULL",
        "NULL IS NULL": "1",
        "1 IS NOT NULL": "1",
        "1 ISNULL": "0",
        "1 NOTNULL": "1",
        "1 IS NOT DISTINCT FROM NULL": "0",
        "NULL AND 0": "0",
        "NULL AND 1": "NULL",
        "NULL OR 1": "1",
        "NOT NULL": "NULL",
        "1 IN (2, NULL)": "NULL",
        "1 IN (1, NULL)": "1",
        "1 NOT IN (2, NULL)": "NULL",
        "NULL IN ()": "0",
        "NULL BETWEEN 1 AND 2": "NULL",
        "coalesce(NULL, NULL, 3)": "3",
        "ifnull(NULL, 'x')": "'x'",
        "nullif(1, 1)": "NULL",
        "nullif(1, 2)": "1",
        "max(1, NULL)": "NULL",
    }));

test("numbers come before texts, and texts before bytes", () =>
    assertValues({
        "1 < 'a'": "1",
        "99 < '1'": "1",
        "'1' = 1": "0",
        "'10' < '9'": "1",
        "'z' < x'00'": "1",
        "1 = 1.0": "1",
        "9007199254740993 = 9007199254740992.0": "0",
        "9007199254740993 > 9007199254740992.0": "1",
        "'a' < 'B'": "0",
        "'a' < 'B' COLLATE NOCASE": "1",
        "'a ' = 'a'": "0",
        "'a ' = 'a' COLLATE RTRIM": "1",
        "CAST('1' AS INTEGER) = '1'": "1",
        "max(1, 'a', 2.5)": "'a'",
        "min(1, 'a', 2.5)": "1",
        "'😀' > '\uffff'": "1",
    }));

test("true and false are 1 and 0, and only a number is true", () =>
    assertValues({
        TRUE: "1",
        "NOT 0.0": "1",
        "NOT 'a'": "1",
        "'1x' AND 1": "1",
        "2 IS TRUE": "1",
        "0 IS NOT TRUE": "1",
        "NULL IS FALSE": "0",
        "1 < 2 < 3": "1",
        "3 > 2 > 1": "0",
        "1 = 1 AND 0 OR 1": "1",
        "NOT 1 = 2": "1",
    }));

test("LIKE and GLOB find texts by a pattern", () =>
    assertValues({
        "'Oslo' LIKE 'o%'": "1",
        "'Oslo' LIKE '_slo'": "1",
        "'Oslo' LIKE 'slo'": "0",
        "'Oslo' NOT LIKE '%x%'": "1",
        "'a_b' LIKE 'a!_b' ESCAPE '!'": "1",
        "'axb' LIKE 'a!_b' ESCAPE '!'": "0",
        "'50% off' LIKE '%!% off' ESCAPE '!'": "1",
        "105 LIKE '1%'": "1",
        "NULL LIKE 'a'": "NULL",
        "'a.c' LIKE 'a.c'": "1",
        "'abc' LIKE 'a.c'": "0",
        "'Oslo' GLOB 'O*'": "1",
        "'Oslo' GLOB 'o*'": "0",
        "'a5' GLOB '?[0-9]'": "1",
        "'a-' GLOB 'a[^0-9]'": "1",
        "'[x]' GLOB '[[]x]'": "1",
        "'line\nbreak' LIKE 'line%'": "1",
        // At the end of a word, a small Σ is another letter, and a small İ has a dot of its own behind it.
        "'ΟΔΟΣ' LIKE 'ΟΔΟΣ'": "1",
        "'İx' LIKE '_x'": "1",
    }));

test("CASE takes the first that holds, and CAST what a value begins with", () =>
    assertValues({
        "CASE 2 WHEN 1 THEN 'a' WHEN 2 THEN 'b' END": "'b'",
        "CASE 3 WHEN 1 THEN 'a' END": "NULL",
        "CASE NULL WHEN NULL THEN 'a' ELSE 'b' END": "'b'",
        "CASE WHEN 0 THEN 1 WHEN 'x' THEN 2 ELSE 3 END": "3",
        "iif(1 > 2, 'a', 'b')": "'b'",
        "CAST('12.7abc' AS INTEGER)": "12",
        "CAST(-3.9 AS INTEGER)": "-3",
        "CAST(1e30 AS INTEGER)": "9223372036854775807",
        "CAST('abc' AS REAL)": "0.0",
        "CAST('1e2' AS NUMERIC)": "100",
        "CAST('1.50' AS NUMERIC)": "1.5",
        "CAST(1.0 AS TEXT)": "'1.0'",
        "CAST(x'41' AS TEXT)": "'A'",
        "CAST('A' AS BLOB)": "X'41'",
        "CAST(NULL AS TEXT)": "NULL",
    }));

test("functions for texts count letters from 1, and backwards from the end", () =>
    assertValues({
        "length('Zoë 😀')": "5",
        "length(x'00ff00')": "3",
        "length(123.5)": "5",
        "octet_length('Zoë')": "4",
        "upper('abc')": "'ABC'",
        "lower('ABC')": "'abc'",
        "trim('  a b ')": "'a b'",
        "ltrim('xxabxx', 'x')": "'abxx'",
        "rtrim('a.,.', '.,')": "'a'",
        "substr('abcdef', 2, 3)": "'bcd'",
        "substr('abcdef', -2)": "'ef'",
        "substr('abcdef', 3, -2)": "'ab'",
        "substr('abcdef', 0, 3)": "'ab'",
        "substr('a😀b', 2, 1)": "'😀'",
        "replace('a-b-c', '-', '+')": "'a+b+c'",
        "replace('abc', '', 'x')": "'abc'",
        "replace(-3, '', 'x')": "'-3'",
        "instr('abcabc', 'ca')": "3",
        "instr('abc', 'x')": "0",
        "instr('abc', '')": "1",
        "char(79, 115, 108, 111)": "'Oslo'",
        "unicode('😀')": "128512",
        "hex('Zoë')": "'5A6FC3AB'",
        "unhex('4F')": "X'4F'",
        "concat('a', NULL, 1)": "'a1'",
        "concat_ws('-', 'a', NULL, 'b')": "'a-b'",
        "printf('%05.2f|%-5s|%5d|%x|%c|%%', 3.14159, 'ab', 42, 255, 'xyz')": "'03.14|ab   |   42|ff|x|%'",
        "printf('%,d %+d %s', 1234567, 5, NULL)": "'1,234,567 +5 '",
        "format('%.3e %g %q', 12345.678, 0.0001, 'it''s')": "'1.235e+04 0.0001 it''''s'",
    }));

test("functions for numbers round halves away from zero", () =>
    assertValues({
        "round(2.5)": "3.0",
        "round(-2.5)": "-3.0",
        "round(1234.5678, 2)": "1234.57",
        "round(7)": "7.0",
        "round('x')": "0.0",
        "abs(-3)": "3",
        "abs('-1.5')": "1.5",
        "sign(-2.5)": "-1",
        "ceil(1.2)": "2.0",
        "floor(-1.2)": "-2.0",
        "trunc(-1.8)": "-1.0",
        "sqrt(9)": "3.0",
        "sqrt(-1)": "NULL",
        "power(2, 10)": "1024.0",
        "mod(7.5, 2)": "1.5",
        "log(100)": "2.0",
        "log(2, 8)": "3.0",
        "log(1, 5)": "NULL",
        "log(0.5, 8)": "NULL",
        "log('10abc')": "NULL",
        "ln(0)": "NULL",
        "typeof(1)": "'integer'",
        "typeof(1.0)": "'real'",
        "typeof('1')": "'text'",
        "typeof(x'')": "'blob'",
        "typeof(NULL)": "'null'",
    }));

test("dates are texts, numbers of days or seconds, and can be moved", () =>
    assertValues({
        "date('2026-10-01')": "'2026-10-01'",
        "date('2026-10-01', '+1 month', 'start of month', '-1 day')": "'2026-10-31'",
        "date('2026-01-31', '+1 month')": "'2026-03-03'",
        "date('2024-02-30')": "'2024-03-01'",
        "date('2026-10-01', 'weekday 1')": "'2026-10-05'",
        "date('2026-13-01')": "NULL",
        "date('some day')": "NULL",
        "time('12:00', '+90 minutes')": "'13:30:00'",
        "datetime(0, 'unixepoch')": "'1970-01-01 00:00:00'",
        "datetime('2026-10-01T12:30:15.678+02:00')": "'2026-10-01 10:30:15'",
        "datetime(2461314.75)": "'2026-10-01 06:00:00'",
        "julianday('2026-10-01 18:00')": "2461315.25",
        "unixepoch('2026-10-01')": "1790812800",
        "strftime('%d.%m.%Y, %H:%M', '2026-10-01 07:05:09')": "'01.10.2026, 07:05'",
        "strftime('%j %w %u %W %s %%', '2026-10-01')": "'274 4 4 39 1790812800 %'",
        "strftime('%Y-%m', '2026-10-01')": "'2026-10'",
        "strftime('%f', '2026-10-01 00:00:01.5')": "'01.500'",
        "julianday('2026-10-03') - julianday('2026-10-01')": "2.0",
    }));

test("the last part of a second doesn't make the next day of it", () =>
    assertValues({
        "datetime('2026-12-31 23:59:59.999999')": "'2026-12-31 23:59:59'",
        "strftime('%f', '2026-12-31T23:59:59.9996Z')": "'59.999'",
        "strftime('%f', '2026-12-31 23:59:59.1236')": "'59.124'",
    }));

test("a time that is in UTC already isn't moved there once more, nor one from here", () =>
    assertValues({
        "datetime('2026-10-01T12:00:00Z', 'utc')": "'2026-10-01 12:00:00'",
        "datetime('2026-10-01 12:00:00+02:00', '+1 day', 'utc')": "'2026-10-02 10:00:00'",
        "abs(julianday('now', 'utc') - julianday('now')) < 0.01": "1",
        "datetime('2026-10-01 12:00', 'localtime', 'localtime') = datetime('2026-10-01 12:00', 'localtime')": "1",
        "datetime('2026-10-01 12:00', 'utc', 'utc') = datetime('2026-10-01 12:00', 'utc')": "1",
        "datetime('2026-10-01 12:00', 'utc', 'localtime')": "'2026-10-01 12:00:00'",
        "datetime('2026-10-01 12:00', 'localtime', 'utc')": "'2026-10-01 12:00:00'",
    }));

test("values in JSON are found by a path", () =>
    assertValues({
        "json_extract('{\"a\":[1,{\"b\":2.5}]}', '$.a[1].b')": "2.5",
        "json_extract('{\"a\":[1,2]}', '$.a')": "'[1,2]'",
        "json_extract('{\"a\":true}', '$.a')": "1",
        "json_extract('{\"a\":1}', '$.b')": "NULL",
        "json_extract('[1,2,3]', '$[#-1]')": "3",
        "'{\"a\":\"x\"}' -> 'a'": "'\"x\"'",
        "'{\"a\":\"x\"}' ->> 'a'": "'x'",
        "'[5,6]' ->> 1": "6",
        "'[5,[6,7]]' ->> '[1][0]'": "6",
        "json_array_length('[1,2,3]')": "3",
        "json_type('{\"a\":null}', '$.a')": "'null'",
        "json_valid('{\"a\":')": "0",
    }));

test("lists and objects out of JSON are written without the spaces that stand in it", () =>
    assertValues({
        "json_extract('{\"a\" : [1, \"b  c\", 1.50]}', '$.a')": "'[1,\"b  c\",1.50]'",
        "'{ \"a\": [ 1,\n 2 ] }' -> 'a'": "'[1,2]'",
        "'{\"a\": [1, {\"b\" : 2}]}' ->> 'a'": "'[1,{\"b\":2}]'",
        "'{\"a\": [1, 2]}' -> '$.a' = '[1,2]'": "1",
        "json_extract('{\"a\": [1, 2], \"b\": \"x y\"}', '$.a', '$.b', '$.c')": "'[[1,2],\"x y\",null]'",
    }));
