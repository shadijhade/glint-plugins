// SQL's functions of numbers.

import type { Cell } from "../data/values.ts";
import { converter, integerOf, realOf } from "./numbers.ts";
import { ofKnown, type Scalar } from "./scalar.ts";

const numeric = converter({ affinity: "numeric", collation: "BINARY" });

/** The number that a value is. A text that is none has no root and the like, though it counts as 0 in a sum. */
function numberIn(cell: Cell): bigint | number | null {
    const value = numeric(cell);
    return typeof value === "bigint" || typeof value === "number" ? value : null;
}

/** A function of numbers with decimals. What has no result, such as the root of -1, is nothing. */
const real = (takes: number, calculate: (...numbers: number[]) => number): Scalar =>
    ofKnown(takes, takes, (values) => {
        const numbers = values.map(numberIn);
        if (numbers.includes(null)) return null;
        const result = calculate(...numbers.map(Number));
        return Number.isNaN(result) ? null : result;
    });

/** One that rounds in its way. Whole numbers stay as they are. */
const rounding = (round: (number: number) => number): Scalar =>
    ofKnown(1, 1, ([value]) => {
        const number = numberIn(value);
        return typeof number === "number" ? round(number) : number;
    });

/** A logarithm. There is none of 0. */
const logarithm = (calculate: (number: number) => number): Scalar =>
    real(1, (number) => (number > 0 ? calculate(number) : NaN));

function absolute([value]: Cell[]): Cell {
    const number = numberIn(value);
    if (typeof number === "bigint" && typeof value !== "string") return number < 0n ? -number : number;
    return Math.abs(realOf(value));
}

/** Rounds to so many digits behind the point. Halves go away from 0. */
function round([value, digits = 0n]: Cell[]): Cell {
    const number = realOf(value);
    const places = Math.min(Math.max(Number(integerOf(digits)), 0), 30);
    // From here on there are no decimals.
    if (Math.abs(number) >= 2 ** 52) return number;
    return places === 0 ? Math.trunc(number + (number < 0 ? -0.5 : 0.5)) : Number(number.toFixed(places));
}

function signOf([value]: Cell[]): Cell {
    const number = numberIn(value);
    return number === null ? null : BigInt(Math.sign(Number(number)));
}

const toTen = logarithm(Math.log10);

/** The logarithm of the second number to the first one. There is none to 1 or less. */
const toBase = real(2, (base, number) => (base > 1 && number > 0 ? Math.log(number) / Math.log(base) : NaN));

export const MATHS: Record<string, Scalar> = {
    abs: ofKnown(1, 1, absolute),
    round: ofKnown(1, 2, round),
    sign: ofKnown(1, 1, signOf),
    ceil: rounding(Math.ceil),
    ceiling: rounding(Math.ceil),
    floor: rounding(Math.floor),
    trunc: rounding(Math.trunc),
    sqrt: real(1, Math.sqrt),
    exp: real(1, Math.exp),
    pow: real(2, Math.pow),
    power: real(2, Math.pow),
    mod: real(2, (a, b) => a % b),
    ln: logarithm(Math.log),
    log2: logarithm(Math.log2),
    log10: toTen,
    log: ofKnown(1, 2, (values, order) => (values.length === 1 ? toTen : toBase).run(values, order)),
    pi: real(0, () => Math.PI),
    sin: real(1, Math.sin),
    cos: real(1, Math.cos),
    tan: real(1, Math.tan),
    asin: real(1, Math.asin),
    acos: real(1, Math.acos),
    atan: real(1, Math.atan),
    atan2: real(2, Math.atan2),
    degrees: real(1, (angle) => (angle * 180) / Math.PI),
    radians: real(1, (angle) => (angle * Math.PI) / 180),
};
