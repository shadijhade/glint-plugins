// What each reader gives of a file: tables with columns, and their rows in pieces.

import type { Row, Rows } from "./values.ts";

/**
 * What the type of a column does to the values that are compared with it in SQL. An expression has "none". With "long",
 * a text is a number with all of its digits, however many there are.
 */
export type Affinity = "none" | "blob" | "text" | "numeric" | "integer" | "real" | "boolean" | "long";

/** How texts compare: as they are, with capitals the same as small letters, or without the spaces at the end. */
export type Collation = "BINARY" | "NOCASE" | "RTRIM";

export type Column = {
    readonly name: string;
    /** Its type in the words of the file. It is empty where the file says none. */
    readonly type: string;
    readonly affinity: Affinity;
    readonly collation?: Collation;
};

export type Table = {
    /** It is empty where the file has no name for its only table. Then the table is called as the file is. */
    readonly name: string;
    readonly columns: readonly Column[];
    /** How many rows there are, if the file says that without being read as a whole. */
    readonly count?: number;
    /** Whether its rows have a number that SQL finds as `rowid`. It is the column behind the last one. */
    readonly hasRowid?: boolean;
    /** Whether its whole numbers have 64 bits at most, as those of SQL do. In other files there can be longer ones. */
    readonly hasSqlNumbers?: boolean;
    /** Whether the file has each column by itself, so that some after the others are read as fast as all at once. */
    readonly isByColumns?: boolean;
    /**
     * The rows in the order of the file. Each has the values of the columns that are asked for, in that order. Nothing
     * else is read, as far as the format allows that.
     */
    rows(columns: readonly number[]): Rows;
};

/** A table that is worked out from others by a question in the file. */
export type View = {
    readonly name: string;
    readonly question: string;
    /** The names of its columns, where they aren't those of the question. */
    readonly columns?: readonly string[];
};

/** A table of which the file holds only some columns, and formulas for the others. */
export type Formulated = {
    readonly name: string;
    readonly columns: readonly (Column & { readonly formula?: string })[];
    /** The table with the columns that the file holds. */
    readonly held: Table;
};

/** What is in a file. */
export type Source = {
    /** What kind of file it is, such as "SQLite 3" or "Parquet". */
    readonly kind: string;
    readonly tables: readonly Table[];
    /** What SQL has to work out from the tables. */
    readonly views: readonly (View | Formulated)[];
    /** What else the file says of itself: names, and what stands for them. An empty text isn't shown. */
    readonly facts: readonly (readonly [name: string, value: string | number])[];
    /** What the person should know before trusting what is shown. */
    readonly notes: readonly string[];
};

/** How many rows a piece has at most, so that a calculation can be stopped between two of them. */
export const PIECE = 2048;

/** How many bytes of rows make a piece, if they are long. There can be a picture in each, or thousands of numbers. */
export const HEAVY = 1 << 22;

/** The numbers of all columns. */
export const allOf = (columns: readonly unknown[]): number[] => [...columns.keys()];

/** Rows that are in memory, in pieces. */
export async function* inPieces(rows: readonly Row[]): Rows {
    for (let at = 0; at < rows.length; at += PIECE) yield rows.slice(at, at + PIECE);
}
