// The functions of SQL that give one value for others: `length(name)`, `round(price, 2)`. Each kind has its own file.

import { hexOf } from "../data/bytes.ts";
import { digitsOf } from "../data/json.ts";
import { type Cell, plain } from "../data/values.ts";
import { DATES } from "./dates.ts";
import { extractAll, isJson, lengthOfList, typeOfJson } from "./json.ts";
import { MATHS } from "./maths.ts";
import { isTrue, textOf } from "./numbers.ts";
import { ofKnown, type Scalar, taking } from "./scalar.ts";
import { TEXTS } from "./texts.ts";

const coalesce = (values: Cell[]) => values.find((value) => value !== null) ?? null;

/** The value behind the first condition that holds, or the last one if it stands alone. */
function choose(values: Cell[]): Cell {
    for (let at = 0; at + 1 < values.length; at += 2) {
        if (isTrue(values[at])) return values[at + 1];
    }
    return values.length % 2 === 1 ? values[values.length - 1] : null;
}

function typeOf([cell]: Cell[]): Cell {
    const value = plain(cell);
    if (value === null) return "null";
    if (typeof value === "bigint") return "integer";
    if (typeof value === "number") return "real";
    return typeof value === "string" ? "text" : "blob";
}

/** The value as it is written in a question. */
function quote([cell]: Cell[]): Cell {
    const value = plain(cell);
    if (value === null) return "NULL";
    if (value instanceof Uint8Array) return `X'${hexOf(value)}'`;
    if (typeof value === "string") return `'${value.replaceAll("'", "''")}'`;
    // SQL has no word for what is infinite, but every number that is too large becomes that.
    if (value === Infinity) return "9.0e+999";
    if (value === -Infinity) return "-9.0e+999";
    const text = textOf(value);
    // 15 digits don't say of every number which one it is.
    return typeof value === "number" && Number(text) !== value ? digitsOf(value) : text;
}

const GENERAL: Record<string, Scalar> = {
    coalesce: taking(2, Infinity, coalesce),
    ifnull: taking(2, 2, coalesce),
    iif: taking(2, Infinity, choose),
    if: taking(2, Infinity, choose),
    typeof: taking(1, 1, typeOf),
    quote: taking(1, 1, quote),
    nullif: taking(2, 2, ([value, other], order) => (order(value, other) === 0 ? null : value)),
    // With one value these two are aggregate functions.
    min: ofKnown(2, Infinity, (values, order) => values.reduce((least, one) => (order(one, least) <= 0 ? one : least))),
    max: ofKnown(2, Infinity, (values, order) => values.reduce((most, one) => (order(one, most) > 0 ? one : most))),
    random: taking(0, 0, () => crypto.getRandomValues(new BigInt64Array(1))[0]),
    json_extract: ofKnown(2, Infinity, extractAll),
    json_array_length: ofKnown(1, 2, lengthOfList),
    json_type: ofKnown(1, 2, typeOfJson),
    json_valid: ofKnown(1, 1, ([value]) => (isJson(textOf(value)) ? 1n : 0n)),
};

export const FUNCTIONS = new Map(Object.entries({ ...GENERAL, ...TEXTS, ...MATHS, ...DATES }));
