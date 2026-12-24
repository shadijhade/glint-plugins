// What a function of SQL is that gives one value for others.

import type { Cell } from "../data/values.ts";

export type Scalar = {
    /** How few values it takes, and how many. */
    readonly least: number;
    readonly most: number;
    /** What it gives. The `order` of two values is the one of the columns that they come from. */
    readonly run: (values: Cell[], order: (first: Cell, second: Cell) => number) => Cell;
};

/** A function that takes from `least` to `most` values. */
export const taking = (least: number, most: number, run: Scalar["run"]): Scalar => ({ least, most, run });

/** One that gives nothing when a value is missing. */
export const ofKnown = (least: number, most: number, run: Scalar["run"]): Scalar =>
    taking(least, most, (values, order) => (values.includes(null) ? null : run(values, order)));
