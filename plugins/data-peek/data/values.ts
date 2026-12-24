// The values in the cells of all tables, whatever file they come from: how they compare, and how they are looked up.

/** What only a text holds exactly: the JSON of a nested column, or a decimal number as it stands in the file. */
type Exact = { readonly json: string } | { readonly decimal: string };

/**
 * A value in a cell. Whole numbers are `bigint`s and all others are `number`s, as SQL tells them apart: 7 / 2 is 3, and
 * 7.0 / 2 is 3.5. There is no `NaN`: it is `null`, as in SQL.
 */
export type Cell = null | boolean | bigint | number | string | Uint8Array | Exact;

export type Row = Cell[];

/** Rows in the pieces in which they come. */
export type Rows = AsyncIterable<Row[]>;

/** What SQL calculates with. */
export type Plain = null | bigint | number | string | Uint8Array;

/** The value as SQL calculates with it: yes is 1, JSON is a text, and a decimal number is a `number`. */
export function plain(value: Cell): Plain {
    if (typeof value === "boolean") return value ? 1n : 0n;
    if (typeof value !== "object" || value === null || value instanceof Uint8Array) return value;
    return "json" in value ? value.json : Number(value.decimal);
}

/** A value as SQL has it, where whole numbers have 64 bits, and longer ones are real. Files can have longer ones. */
export const inSql = <Of extends Plain>(value: Of): Of | number =>
    typeof value === "bigint" && BigInt.asIntN(64, value) !== value ? Number(value) : value;

/** The order of two values as SQLite has it: first nothing, then numbers, texts and bytes. */
export function compare(first: Cell, second: Cell): number {
    const a = plain(first);
    const b = plain(second);
    if (typeof a === "string" && typeof b === "string") return compareTexts(a, b);
    if (isNumber(a) && isNumber(b)) return compareNumbers(a, b);
    if (a instanceof Uint8Array && b instanceof Uint8Array) return compareBytes(a, b);
    return rankOf(a) - rankOf(b);
}

function isNumber(value: Plain): value is bigint | number {
    return typeof value === "bigint" || typeof value === "number";
}

function rankOf(value: Plain): number {
    if (value === null) return 0;
    if (isNumber(value)) return 1;
    return typeof value === "string" ? 2 : 3;
}

/** Whole numbers are compared by all of their digits. Beside a real one, a long one counts as real, too. */
function compareNumbers(a: bigint | number, b: bigint | number): number {
    if (typeof a !== typeof b) [a, b] = [inSql(a), inSql(b)];
    return a < b ? -1 : a > b ? 1 : 0;
}

/** The order of two texts by the numbers of their characters, as SQLite compares their bytes in UTF-8. */
function compareTexts(a: string, b: string): number {
    if (a === b) return 0;
    const length = Math.min(a.length, b.length);
    for (let at = 0; at < length; at += 1) {
        const first = a.charCodeAt(at);
        const second = b.charCodeAt(at);
        if (first !== second) return placeOf(first) - placeOf(second);
    }
    return a.length - b.length;
}

/** Halves of characters above U+FFFF have lower numbers than U+E000 to U+FFFF, though they stand for higher ones. */
function placeOf(half: number): number {
    if (half < 0xd800) return half;
    return half < 0xe000 ? half + 0x2000 : half - 0x800;
}

function compareBytes(a: Uint8Array, b: Uint8Array): number {
    const length = Math.min(a.length, b.length);
    for (let at = 0; at < length; at += 1) {
        if (a[at] !== b[at]) return a[at] - b[at];
    }
    return a.length - b.length;
}

/**
 * What finds a value in a `Map`. Values that are equal have the same one, such as 1 and 1.0. Only a whole number that
 * is too long for SQL has another one than the real number that it is there.
 */
export type Key = null | bigint | number | string;

export function keyOf(cell: Cell): Key {
    const value = plain(cell);
    if (typeof value === "number") return Number.isInteger(value) ? inSql(BigInt(value)) : value;
    // No text begins with the second half of a character, so bytes are never taken for one.
    return value instanceof Uint8Array ? `\udc00${LETTERS.decode(value)}` : value;
}

/** In this encoding, each byte is a letter of its own. */
const LETTERS = new TextDecoder("windows-1252");

/** One key for several values. */
export function keyOfAll(values: readonly Cell[]): Key {
    if (values.length === 1) return keyOf(values[0]);
    let all = "";
    for (const value of values) {
        const key = keyOf(value);
        if (key === null) all += "-";
        else if (typeof key === "string") all += `${key.length}:${key}`;
        else all += typeof key === "bigint" ? `i${key};` : `r${key};`;
    }
    return all;
}

/** About how many bytes of memory a row takes that is kept in a list. */
export function weightOf(cells: readonly Cell[]): number {
    let weight = 56;
    for (const cell of cells) weight += 8 + weightOfCell(cell);
    return weight;
}

/** About how many bytes a value takes besides its place in a row. */
export function weightOfCell(cell: Cell): number {
    if (cell === null || typeof cell === "boolean") return 0;
    if (typeof cell === "string") return weightOfText(cell);
    if (typeof cell !== "object") return 24;
    if (cell instanceof Uint8Array) return 250 + cell.length;
    return 30 + weightOfText("json" in cell ? cell.json : cell.decimal);
}

/** One letter that isn't in Latin-1 makes a text take two bytes for each of them. */
const WIDE = /[^\0-\xff]/;
const weightOfText = (text: string) => 24 + (WIDE.test(text) ? 2 : 1) * text.length;

/** About how many bytes the place of a key in a `Map` takes, besides the key. */
export const ENTRY = 56;
