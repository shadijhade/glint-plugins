// Finds rows of numbers that are the same, so that a format writes each only once.

import type { Floats, Numbers } from "./model.ts";

/** One number for each row: every `step`th of `values`, from the one at `from` on. */
export interface Column {
    readonly values: Numbers;
    readonly step: number;
    readonly from: number;
}

export interface Joined {
    /** For each row the number of what it has. They are given in the order in which something new comes. */
    readonly numbers: Numbers;
    /** For each of these numbers the first row that has it. */
    readonly firsts: Numbers;
}

/** The columns of a table that has `width` numbers in each row. */
export const columnsOf = (values: Numbers | undefined, width = 1): Column[] =>
    values ? Array.from({ length: width }, (_, from) => ({ values, step: width, from })) : [];

/** Numbers with a point by their bits: those with the same ones are the same. */
export const bitsOf = (floats: Floats | undefined): Numbers | undefined =>
    floats && new Uint32Array(floats.buffer, floats.byteOffset, floats.length);

/** Numbers the first `count` rows of a table. Two have the same number if they are the same in all `columns`. */
export function joinRows(columns: readonly Column[], count: number): Joined {
    const slots = new Uint32Array(2 ** Math.ceil(Math.log2(count * 1.5 + 2)));
    const mask = slots.length - 1;
    const numbers = new Uint32Array(count);
    const firsts = new Uint32Array(count);
    let known = 0;
    for (let row = 0; row < count; row += 1) {
        let slot = hashOf(columns, row) & mask;
        while (slots[slot] !== 0 && !isSame(columns, firsts[slots[slot] - 1], row)) slot = (slot + 1) & mask;
        if (slots[slot] === 0) {
            firsts[known] = row;
            known += 1;
            slots[slot] = known;
        }
        numbers[row] = slots[slot] - 1;
    }
    return { numbers, firsts: firsts.slice(0, known) };
}

function hashOf(columns: readonly Column[], row: number): number {
    let hash = 0;
    for (let at = 0; at < columns.length; at += 1) {
        const { values, step, from } = columns[at];
        hash = Math.imul(hash ^ values[row * step + from], 0x9e3779b1);
        hash ^= hash >>> 15;
    }
    return hash;
}

function isSame(columns: readonly Column[], one: number, other: number): boolean {
    for (let at = 0; at < columns.length; at += 1) {
        const { values, step, from } = columns[at];
        if (values[one * step + from] !== values[other * step + from]) return false;
    }
    return true;
}
