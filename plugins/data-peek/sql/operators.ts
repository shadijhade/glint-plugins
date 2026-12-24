// What the operators of SQL do that calculate something of two values. Where one is missing, so is the result.

import type { Cell } from "../data/values.ts";
import { extract } from "./json.ts";
import { fitsInteger, integerOf, numberOf, realOf, textOf } from "./numbers.ts";
import type { Operator } from "./syntax.ts";

type Calculate = (first: Cell, second: Cell) => Cell;

const divide = arithmetic(
    (a, b) => a / b,
    (a, b) => a / b,
);

export const OPERATORS: Partial<Record<Operator, Calculate>> = {
    "+": arithmetic(
        (a, b) => a + b,
        (a, b) => a + b,
    ),
    "-": arithmetic(
        (a, b) => a - b,
        (a, b) => a - b,
    ),
    "*": arithmetic(
        (a, b) => a * b,
        (a, b) => a * b,
    ),
    "/": known((a, b) => (realOf(b) === 0 ? null : divide(a, b))),
    "%": known(remainder),
    "&": known((a, b) => integerOf(a) & integerOf(b)),
    "|": known((a, b) => integerOf(a) | integerOf(b)),
    "<<": known((a, b) => shift(integerOf(a), integerOf(b))),
    ">>": known((a, b) => shift(integerOf(a), -integerOf(b))),
    "||": known((a, b) => textOf(a) + textOf(b)),
    "->": known((a, b) => extract(a, b, "json")),
    "->>": known((a, b) => extract(a, b, "value")),
};

function known(calculate: Calculate): Calculate {
    return (first, second) => (first === null || second === null ? null : calculate(first, second));
}

/** Whole numbers stay whole, unless the result has more than 64 bits. */
function arithmetic(whole: (a: bigint, b: bigint) => bigint, real: (a: number, b: number) => number): Calculate {
    return known((first, second) => {
        const a = numberOf(first);
        const b = numberOf(second);
        if (typeof a === "bigint" && typeof b === "bigint") {
            const result = whole(a, b);
            if (fitsInteger(result)) return result;
        }
        const result = real(Number(a), Number(b));
        return Number.isNaN(result) ? null : result;
    });
}

/** What a division leaves. It is one of whole numbers, whatever the two are. */
function remainder(first: Cell, second: Cell): Cell {
    const divisor = integerOf(second);
    if (divisor === 0n) return null;
    const rest = integerOf(first) % divisor;
    const areWhole = typeof numberOf(first) === "bigint" && typeof numberOf(second) === "bigint";
    return areWhole ? rest : Number(rest);
}

/** Moves the bits of a number to the left, or to the right by less than 0. */
function shift(value: bigint, by: bigint): bigint {
    if (by <= -64n) return value < 0n ? -1n : 0n;
    return by >= 64n ? 0n : BigInt.asIntN(64, value << by);
}
