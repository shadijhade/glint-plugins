// What the values of a column are, where a file has all of them only as texts.

import { realFrom } from "../../data/json.ts";
import type { Affinity } from "../../data/table.ts";
import type { Cell } from "../../data/values.ts";

export type Kind = {
    readonly type: string;
    readonly affinity: Affinity;
    /** How all of its values look, unless they can be anything. */
    readonly looks?: RegExp;
    /** What a text of this column is as a value. One that doesn't look like the others stays a text. */
    readonly cellOf: (text: string) => Cell;
};

// What begins with a 0 or a + is a code or a phone number, and has to stay as it is.
const WHOLE = /^-?(?:0|[1-9]\d*)$/;
const NUMBER = /^-?(?:(?:0|[1-9]\d*)(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const WITH_COMMA = /^-?(?:0|[1-9]\d*)(?:,\d+)?$/;
const YES_OR_NO = /^(?:true|false|True|False|TRUE|FALSE)$/;
const DATE = /^\d{4}-\d\d-\d\d$/;
const MOMENT = /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d)?$/;

/** What programs write between numbers and dates where there is none. Between texts it can mean something. */
const MISSING = /^(?:|-|NA|N\/A|n\/a|NaN|nan|NULL|null|None|\\N)$/;

const TEXT: Kind = { type: "text", affinity: "text", cellOf: (text) => text };

/** A type, with how all of its values look, and what a text is that looks so. */
function kind(type: string, affinity: Affinity, looks: RegExp, read: (text: string) => Cell | undefined) {
    const cellOf = (text: string): Cell => {
        const short = text.trim();
        const found = read(short);
        if (found !== undefined) return found;
        return MISSING.test(short) ? null : text;
    };
    return { type, affinity, looks, cellOf };
}

const realOf = (text: string) => (NUMBER.test(text) ? realFrom(text) : undefined);
const NUMBER_WITH_COMMA = kind("real", "real", WITH_COMMA, (text) => realOf(text.replace(",", ".")));

/** The first one counts that all values of a column look like. */
const KINDS = [
    // Only the beginning of the file has been looked at, so that there can be numbers with decimals further down.
    kind("integer", "integer", WHOLE, (text) => (WHOLE.test(text) ? BigInt(text) : realOf(text))),
    kind("real", "real", NUMBER, realOf),
    NUMBER_WITH_COMMA,
    kind("boolean", "boolean", YES_OR_NO, (text) => (YES_OR_NO.test(text) ? /^t/i.test(text) : undefined)),
    kind("date", "text", DATE, (text) => (DATE.test(text) ? text : undefined)),
    kind("timestamp", "text", MOMENT, (text) => (MOMENT.test(text) ? text : undefined)),
];

/** The type of a column with these values. In some files, a comma is what stands before the decimals. */
export function kindOf(values: readonly (string | null)[], hasCommas: boolean): Kind {
    const known = values.flatMap((value) => (value === null || MISSING.test(value.trim()) ? [] : [value.trim()]));
    if (known.length === 0) return TEXT;
    // Elsewhere, 1,234 can be more than a thousand.
    const isClear = hasCommas || known.some((value) => /,(?:\d\d?|\d{4,})$/.test(value));
    const all = isClear ? KINDS : KINDS.filter((one) => one !== NUMBER_WITH_COMMA);
    return all.find(({ looks }) => known.every((value) => looks.test(value))) ?? TEXT;
}
