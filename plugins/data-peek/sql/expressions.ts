// Reads the expressions of a question. The functions stand in the order in which SQL's operators bind, loosest first.

import { bytesFromHex } from "../data/bytes.ts";
import type { Collation } from "../data/table.ts";
import { say } from "../words.ts";
import { checkLength, type Cursor } from "./cursor.ts";
import { Mistake } from "./mistake.ts";
import { fitsInteger } from "./numbers.ts";
import { readOrders, readQuery } from "./queries.ts";
import type { Call, Expression, Operator } from "./syntax.ts";

type Read = (cursor: Cursor) => Expression;

export const readExpression: Read = (cursor) => readChain(cursor, ["OR"], readAnds);

const readAnds: Read = (cursor) => readChain(cursor, ["AND"], readNot);

function readNot(cursor: Cursor): Expression {
    const { at } = cursor.peek();
    return cursor.takes("NOT")
        ? not(
              cursor.deeper(() => readNot(cursor)),
              at,
          )
        : readTests(cursor);
}

function readTests(cursor: Cursor): Expression {
    let left = readComparisons(cursor);
    for (let length = 1; ; length += 1) {
        const { at } = cursor.peek();
        const test = readTest(cursor, left);
        if (!test) return left;
        checkLength(length, at);
        left = test;
    }
}

const readComparisons: Read = (cursor) => readChain(cursor, ["<", "<=", ">", ">="], readBits);
const readBits: Read = (cursor) => readChain(cursor, ["&", "|", "<<", ">>"], readSums);
const readSums: Read = (cursor) => readChain(cursor, ["+", "-"], readProducts);
const readProducts: Read = (cursor) => readChain(cursor, ["*", "/", "%"], readTexts);
const readTexts: Read = (cursor) => readChain(cursor, ["||", "->", "->>"], readCollated);

/** What stands between operators that bind equally: `a - b + c` is `(a - b) + c`. */
function readChain(cursor: Cursor, operators: readonly Operator[], read: Read): Expression {
    let left = read(cursor);
    for (let length = 1; ; length += 1) {
        const { key, at } = cursor.peek();
        const operator = operators.find((operator) => operator === key);
        if (!operator) return left;
        checkLength(length, at);
        cursor.next();
        left = { at, kind: "binary", operator, left, right: read(cursor) };
    }
}

/** What stands behind a value and asks something of it: `= 1`, `IS NULL`, `NOT IN (1, 2)`. */
function readTest(cursor: Cursor, of: Expression): Expression | undefined {
    const { at } = cursor.peek();
    const equals = (right: Expression): Expression => ({ at, kind: "binary", operator: "=", left: of, right });
    if (cursor.takes("=") || cursor.takes("==")) return equals(readComparisons(cursor));
    if (cursor.takes("<>") || cursor.takes("!=")) return not(equals(readComparisons(cursor)), at);
    if (cursor.takes("ISNULL")) return isNull(of, at);
    if (cursor.takes("NOTNULL") || cursor.takes("NOT", "NULL")) return not(isNull(of, at), at);
    if (cursor.takes("IS")) return readIs(cursor, of, at);

    const isNot = cursor.takes("NOT");
    const test = readMatch(cursor, of, at);
    if (test) return isNot ? not(test, at) : test;
    if (!isNot) return undefined;
    throw cursor.missing(say("IN, LIKE or BETWEEN is missing at the end"), (found) =>
        say("IN, LIKE or BETWEEN is missing before “{found}”", { found }),
    );
}

function readIs(cursor: Cursor, of: Expression, at: number): Expression {
    const isNot = cursor.takes("NOT");
    let test: Expression;
    if (cursor.takes("DISTINCT", "FROM")) {
        test = not({ at, kind: "binary", operator: "IS", left: of, right: readComparisons(cursor) }, at);
    } else if (cursor.takes("TRUE")) {
        test = { at, kind: "truth", of, is: true };
    } else if (cursor.takes("FALSE")) {
        test = { at, kind: "truth", of, is: false };
    } else {
        test = { at, kind: "binary", operator: "IS", left: of, right: readComparisons(cursor) };
    }
    return isNot ? not(test, at) : test;
}

function readMatch(cursor: Cursor, of: Expression, at: number): Expression | undefined {
    if (cursor.takes("LIKE")) {
        const pattern = readComparisons(cursor);
        const escape = cursor.takes("ESCAPE") ? readComparisons(cursor) : undefined;
        return { at, kind: "like", how: "LIKE", of, pattern, escape };
    }
    if (cursor.takes("GLOB")) return { at, kind: "like", how: "GLOB", of, pattern: readComparisons(cursor) };
    if (cursor.takes("BETWEEN")) {
        const from = readComparisons(cursor);
        cursor.expects("AND");
        return { at, kind: "between", of, from, to: readComparisons(cursor) };
    }
    if (cursor.takes("IN")) return cursor.inside(() => readAmong(cursor, of, at));
    const { key } = cursor.peek();
    if (key === "REGEXP" || key === "MATCH") {
        throw new Mistake(cursor.peek().at, say("{word} isn't there. LIKE and GLOB are", { word: key }));
    }
    return undefined;
}

function readAmong(cursor: Cursor, of: Expression, at: number): Expression {
    if (beginsQuery(cursor)) return { at, kind: "inQuery", of, query: readQuery(cursor) };
    const list = cursor.peek().key === ")" ? [] : cursor.list(() => readExpression(cursor));
    const [only] = list;
    // In more brackets than it needs, a query still gives all of its rows.
    if (list.length === 1 && only.kind === "query") return { at, kind: "inQuery", of, query: only.query };
    return { at, kind: "in", of, list };
}

function readCollated(cursor: Cursor): Expression {
    const of = readUnary(cursor);
    const { at } = cursor.peek();
    return cursor.takes("COLLATE") ? { at, kind: "collate", of, collation: readCollation(cursor) } : of;
}

function readCollation(cursor: Cursor): Collation {
    const { at } = cursor.peek();
    const name = cursor.name().toUpperCase();
    if (name === "BINARY" || name === "NOCASE" || name === "RTRIM") return name;
    throw new Mistake(at, say("There are BINARY, NOCASE and RTRIM behind COLLATE, and no “{name}”", { name }));
}

/** A value with its sign, and nothing that could stand behind it. */
export function readUnary(cursor: Cursor): Expression {
    const { at, key } = cursor.peek();
    if (key !== "-" && key !== "+" && key !== "~") return readPrimary(cursor);
    cursor.next();
    // The least whole number has no counterpart above 0, so the sign belongs to the number.
    if (key === "-" && cursor.peek().kind === "number") {
        return { at, kind: "value", ...numberFrom(cursor.next().text, -1n) };
    }
    return { at, kind: "unary", operator: key, of: cursor.deeper(() => readUnary(cursor)) };
}

function readPrimary(cursor: Cursor): Expression {
    const { kind, at, key, text } = cursor.peek();
    switch (kind) {
        case "number":
            cursor.next();
            return { at, kind: "value", ...numberFrom(text, 1n) };
        case "text":
            cursor.next();
            return { at, kind: "value", value: text };
        case "blob":
            cursor.next();
            return { at, kind: "value", value: bytesFromHex(text.slice(2, -1)) };
        case "word":
            return readWord(cursor);
        case "name":
            return readColumn(cursor);
        default:
            if (key === "(") return readBrackets(cursor);
            throw missingValue(cursor);
    }
}

function readBrackets(cursor: Cursor): Expression {
    const { at } = cursor.peek();
    return cursor.inside(() => {
        if (beginsQuery(cursor)) return { at, kind: "query", query: readQuery(cursor) };
        const value = readExpression(cursor);
        if (cursor.peek().key !== ",") return value;
        throw new Mistake(at, say("Several values in brackets can stand only behind IN"));
    });
}

/** What begins with a word: one that has a meaning of its own, a function, or the name of a column. */
function readWord(cursor: Cursor): Expression {
    const { at, key } = cursor.peek();
    const value = CONSTANTS.get(key);
    if (value !== undefined) {
        cursor.next();
        return { at, kind: "value", value };
    }
    const now = NOW.get(key);
    if (now) {
        cursor.next();
        return { ...NO_VALUES, at, kind: "call", text: key, name: now, values: [{ at, kind: "value", value: "now" }] };
    }
    if (cursor.takes("CASE")) return cursor.deeper(() => readCase(cursor, at));
    if (cursor.takes("CAST")) return readCast(cursor, at);
    if (cursor.takes("EXISTS")) return { at, kind: "exists", query: cursor.inside(() => readQuery(cursor)) };
    if (!cursor.isName()) throw missingValue(cursor);
    return cursor.peek(1).key === "(" ? readCall(cursor) : readColumn(cursor);
}

const CONSTANTS = new Map([
    ["NULL", null],
    ["TRUE", 1n],
    ["FALSE", 0n],
]);

/** The functions that say what the date and the time are now. */
const NOW = new Map([
    ["CURRENT_DATE", "date"],
    ["CURRENT_TIME", "time"],
    ["CURRENT_TIMESTAMP", "datetime"],
]);

const NO_VALUES = { values: [], isStar: false, isDistinct: false, order: [] };

function readCase(cursor: Cursor, at: number): Expression {
    const of = cursor.peek().key === "WHEN" ? undefined : readExpression(cursor);
    const cases: { when: Expression; then: Expression }[] = [];
    do {
        cursor.expects("WHEN");
        const when = readExpression(cursor);
        cursor.expects("THEN");
        cases.push({ when, then: readExpression(cursor) });
    } while (cursor.peek().key === "WHEN");
    const otherwise = cursor.takes("ELSE") ? readExpression(cursor) : undefined;
    cursor.expects("END");
    return { at, kind: "case", of, cases, otherwise };
}

function readCast(cursor: Cursor, at: number): Expression {
    return cursor.inside(() => {
        const of = readExpression(cursor);
        cursor.expects("AS");
        let to = cursor.name();
        while (cursor.isName()) to += ` ${cursor.name()}`;
        // How long it is, as in VARCHAR(20), changes nothing.
        if (cursor.peek().key === "(") cursor.inside(() => cursor.list(() => readUnary(cursor)));
        return { at, kind: "cast", of, to };
    });
}

function readCall(cursor: Cursor): Call {
    const { at, text } = cursor.next();
    const given = cursor.inside(() => {
        if (cursor.takes("*")) return { ...NO_VALUES, isStar: true };
        if (cursor.peek().key === ")") return NO_VALUES;
        const isDistinct = cursor.takes("DISTINCT");
        const values = cursor.list(() => readExpression(cursor));
        const order = cursor.takes("ORDER", "BY") ? readOrders(cursor) : [];
        return { values, isStar: false, isDistinct, order };
    });
    const hasFilter = cursor.takes("FILTER");
    const where = hasFilter
        ? cursor.inside(() => {
              cursor.expects("WHERE");
              return readExpression(cursor);
          })
        : undefined;
    if (cursor.peek().key === "OVER") {
        throw new Mistake(cursor.peek().at, say("Functions with OVER aren't there. GROUP BY and queries in FROM are"));
    }
    return { at, kind: "call", text: cursor.textFrom(at), name: text.toLowerCase(), where, ...given };
}

function readColumn(cursor: Cursor): Expression {
    const { at, kind } = cursor.peek();
    const names = [cursor.name()];
    while (names.length < 3 && cursor.takes(".")) names.push(cursor.name());
    const [name, ...tables] = names.reverse();
    // With three, the first one is a file, and the table's name says enough.
    return { at, kind: "column", table: tables[0], name, isQuoted: kind === "name" };
}

export function beginsQuery(cursor: Cursor): boolean {
    return ["SELECT", "WITH", "VALUES"].includes(cursor.peek().key);
}

function missingValue(cursor: Cursor): Mistake {
    return cursor.missing(say("A value is missing at the end"), (found) =>
        say("A value is missing before “{found}”", { found }),
    );
}

const not = (of: Expression, at: number): Expression => ({ at, kind: "unary", operator: "NOT", of });

const isNull = (left: Expression, at: number): Expression => ({
    at,
    kind: "binary",
    operator: "IS",
    left,
    right: { at, kind: "value", value: null },
});

/** A number as it is written, with its sign. */
function numberFrom(written: string, sign: 1n | -1n): { value: bigint | number; long?: bigint } {
    const digits = written.replaceAll("_", "");
    if (/^0x/i.test(digits)) return { value: BigInt.asIntN(64, sign * BigInt(digits)) };
    const whole = /^\d+$/.test(digits) ? sign * BigInt(digits) : undefined;
    if (whole !== undefined && fitsInteger(whole)) return { value: whole };
    return { value: Number(sign) * Number(digits), long: whole };
}
