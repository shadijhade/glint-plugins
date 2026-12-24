// printf, which writes values into a text: `printf('%.2f %s', price, currency)`.

import type { Cell } from "../data/values.ts";
import { integerOf, realOf, textOf } from "./numbers.ts";

const PLACE = /%([-+ 0,#!]*)(\*|\d+)?(?:\.(\*|\d+))?l{0,2}([a-zA-Z%])/g;

/** The flags, the least width and the number of decimals of a place. */
type Way = { readonly flags: string; readonly width: number; readonly digits: number | undefined };

/** Writes the values into the places that the first of them has. A value that is missing counts as 0 or as empty. */
export function written([format, ...values]: Cell[]): Cell {
    if (format === null) return null;
    let next = 0;
    const take = () => values[next++] ?? null;
    const given = (written: string | undefined) => {
        if (written === undefined) return undefined;
        return written === "*" ? Number(integerOf(take())) : Number(written);
    };
    return textOf(format).replace(PLACE, (place: string, flags: string, width?: string, digits?: string, kind = "") => {
        if (kind === "%") return "%";
        const write = KINDS[kind];
        if (!write) return place;
        const way = { flags, width: given(width) ?? 0, digits: given(digits) };
        return padded(write(take(), way), kind, way);
    });
}

const KINDS: Record<string, (value: Cell, way: Way) => string> = {
    d: whole,
    i: whole,
    u: (value) => String(BigInt.asUintN(64, integerOf(value))),
    f: (value, way) => signed(realOf(value), way, (number) => grouped(fixed(number, way.digits ?? 6), way)),
    e: (value, way) => signed(realOf(value), way, (number) => scientific(number, way.digits ?? 6)),
    E: (value, way) => KINDS.e(value, way).toUpperCase(),
    g: (value, way) => signed(realOf(value), way, (number) => shortest(number, way)),
    G: (value, way) => KINDS.g(value, way).toUpperCase(),
    x: (value, { flags }) => (flags.includes("#") ? "0x" : "") + BigInt.asUintN(64, integerOf(value)).toString(16),
    X: (value, way) => KINDS.x(value, way).toUpperCase().replace("0X", "0x"),
    o: (value) => BigInt.asUintN(64, integerOf(value)).toString(8),
    s: (value, { digits }) => (digits === undefined ? textOf(value) : [...textOf(value)].slice(0, digits).join("")),
    c: (value) => [...textOf(value)][0] ?? "",
    q: (value) => (value === null ? "(NULL)" : textOf(value).replaceAll("'", "''")),
    Q: (value) => (value === null ? "NULL" : `'${textOf(value).replaceAll("'", "''")}'`),
    w: (value) => (value === null ? "(NULL)" : textOf(value).replaceAll('"', '""')),
};

function whole(value: Cell, way: Way): string {
    const number = integerOf(value);
    const digits = String(number < 0n ? -number : number).padStart(way.digits ?? 1, "0");
    return signOf(number < 0n, way) + grouped(digits, way);
}

function signed(number: number, way: Way, write: (number: number) => string): string {
    if (!Number.isFinite(number)) return signOf(number < 0, way) + "Inf";
    return signOf(number < 0, way) + write(Math.abs(number));
}

function signOf(isNegative: boolean, { flags }: Way): string {
    if (isNegative) return "-";
    if (flags.includes("+")) return "+";
    return flags.includes(" ") ? " " : "";
}

function fixed(number: number, digits: number): string {
    // JavaScript goes over to "1e+21" from there on.
    if (number >= 1e21) return `${BigInt(number)}${digits ? "." : ""}${"0".repeat(digits)}`;
    return number.toFixed(Math.min(digits, 100));
}

function scientific(number: number, digits: number): string {
    return number.toExponential(Math.min(digits, 100)).replace(/e([+-])(\d)$/, "e$10$2");
}

/** The shorter one of the two ways, without zeros at the end. */
function shortest(number: number, { flags, digits = 6 }: Way): string {
    const precision = Math.min(Math.max(digits, 1), 100);
    const exponent = number === 0 ? 0 : Number(number.toExponential(precision - 1).split("e")[1]);
    const isLong = exponent < -4 || exponent >= precision;
    const text = isLong ? scientific(number, precision - 1) : fixed(number, precision - 1 - exponent);
    return flags.includes("#") ? text : text.replace(/\.?0+(?=e|$)/, (zeros) => (text.includes(".") ? "" : zeros));
}

/** With a comma between each three digits before the point. */
function grouped(digits: string, { flags }: Way): string {
    if (!flags.includes(",")) return digits;
    const [before, behind] = digits.split(".");
    const groups = before.replace(/\B(?=(?:\d{3})+$)/g, ",");
    return behind === undefined ? groups : `${groups}.${behind}`;
}

/** As wide as it has to be: with spaces, or with zeros behind the sign of a number. */
function padded(text: string, kind: string, { flags, width }: Way): string {
    if (flags.includes("-")) return text.padEnd(width);
    if (!flags.includes("0") || "scqQw".includes(kind)) return text.padStart(width);
    const sign = /^[-+ ]?/.exec(text)?.[0] ?? "";
    return sign + text.slice(sign.length).padStart(width - sign.length, "0");
}
