// Numbers as they stand in the bytes of a file, and how they become those that a cell has.

import { broken } from "./broken.ts";
import { hexOf } from "./bytes.ts";
import { realFrom } from "./json.ts";
import type { Cell } from "./values.ts";

/** The whole number in these bytes, of which the first one has the highest digits. */
export function wholeFrom(bytes: Uint8Array): bigint {
    return bytes.length ? BigInt.asIntN(bytes.length * 8, BigInt(`0x${hexOf(bytes)}`)) : 0n;
}

/** No format has numbers with more digits. A broken file can say that there are millions. */
const MOST_DIGITS = 80;

/** A decimal number from all its digits, of which so many stand behind the point. */
export function decimalOf(whole: bigint, behindPoint: number): Cell {
    if (Math.abs(behindPoint) > MOST_DIGITS) throw broken();
    if (behindPoint <= 0) return whole * 10n ** BigInt(-behindPoint);
    const digits = String(whole < 0n ? -whole : whole).padStart(behindPoint + 1, "0");
    const written = `${digits.slice(0, -behindPoint)}.${digits.slice(-behindPoint)}`;
    return realFrom(whole < 0n ? `-${written}` : written);
}

/** A number of 64 bits. There is no `NaN` in a cell. */
export const doubleOf = (number: number): Cell => (Number.isNaN(number) ? null : number);

/**
 * A number of 32 bits, which has about seven digits. It is the shortest one with this value: 0.1 and no more digits.
 */
export function singleOf(number: number): Cell {
    if (Number.isNaN(number)) return null;
    const isShort = Number.isInteger(number) && Math.abs(number) < 2 ** 24;
    if (isShort || !Number.isFinite(number)) return number;
    for (let digits = 6; digits < 9; digits += 1) {
        const short = Number(number.toPrecision(digits));
        if (Math.fround(short) === number) return short;
    }
    return Number(number.toPrecision(9));
}

/** A number of 16 bits: a sign, five bits for the power of two and ten for the digits. */
export function halfOf(bits: number): Cell {
    const sign = bits & 0x8000 ? -1 : 1;
    const power = (bits >> 10) & 31;
    const digits = bits & 1023;
    if (power === 31) return digits ? null : sign * Infinity;
    return power === 0 ? sign * digits * 2 ** -24 : sign * (1024 + digits) * 2 ** (power - 25);
}
