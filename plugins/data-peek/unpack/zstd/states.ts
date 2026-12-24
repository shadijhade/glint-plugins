// The tables by which zstd's streams are read (FSE). Each state has a symbol, and the next bits lead to the next one.

import { broken } from "../../data/broken.ts";
import { bitsAt } from "./bits.ts";

/**
 * For each state its symbol, and the next one: a `base` and what the next bits say, which are so many as in `widths`.
 */
export type States = {
    /** How many bits the first state takes. */
    readonly log: number;
    readonly symbols: Uint8Array;
    readonly widths: Uint8Array;
    readonly bases: Uint16Array;
};

/** The table in which only one symbol stands. */
export const statesOfOne = (symbol: number): States => ({
    log: 0,
    symbols: Uint8Array.of(symbol),
    widths: new Uint8Array(1),
    bases: new Uint16Array(1),
});

/** The table for symbols with these shares. One with -1 is so rare that it has a single state, which needs all bits. */
export function statesOf(shares: readonly number[], log: number): States {
    const size = 1 << log;
    const symbols = new Uint8Array(size);
    let end = size;
    for (const [symbol, share] of shares.entries()) {
        if (share < 0) {
            end -= 1;
            symbols[end] = symbol;
        }
    }
    // The format spreads the states of a symbol over the table with this step.
    const step = (size >> 1) + (size >> 3) + 3;
    let at = 0;
    for (const [symbol, share] of shares.entries()) {
        for (let count = 0; count < share; count += 1) {
            symbols[at] = symbol;
            do at = (at + step) % size;
            while (at >= end);
        }
    }
    const next = shares.map(Math.abs);
    const widths = new Uint8Array(size);
    const bases = new Uint16Array(size);
    for (const [state, symbol] of symbols.entries()) {
        const place = next[symbol];
        next[symbol] += 1;
        widths[state] = log - 31 + Math.clz32(place);
        bases[state] = (place << widths[state]) - size;
    }
    return { log, symbols, widths, bases };
}

/** Reads the shares of the symbols, and gives their table and where the bytes go on. */
export function readStates(bytes: Uint8Array, start: number, mostLog: number, mostSymbols: number) {
    let at = 0;
    const next = (count: number) => {
        at += count;
        return bitsAt(bytes, start, at - count, count);
    };
    const log = next(4) + 5;
    if (log > mostLog) throw broken();
    const shares: number[] = [];
    let left = 1 << log;
    while (left > 0) {
        // It takes as many bits as the greatest share that is left. The lowest values take one bit less.
        const width = 32 - Math.clz32(left + 1);
        const short = 2 ** width - 2 - left;
        let value = next(width - 1);
        if (value >= short) {
            value += next(1) << (width - 1);
            if (value >= 2 ** (width - 1)) value -= short;
        }
        const share = value - 1;
        shares.push(share);
        left -= Math.abs(share);
        // Behind a share of 0, two bits say how many more there are, and if that is 3 so do the next two.
        for (let more = share === 0 ? 3 : 0; more === 3;) {
            more = next(2);
            for (let count = 0; count < more; count += 1) shares.push(0);
        }
        if (shares.length > mostSymbols || start + at / 8 > bytes.length) throw broken();
    }
    if (left < 0) throw broken();
    return { states: statesOf(shares, log), end: start + Math.ceil(at / 8) };
}
