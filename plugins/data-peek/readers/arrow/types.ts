// The types of the values in an Arrow file: what they are called, and how they lie in the file.

import { broken } from "../../data/broken.ts";
import { copyOf, utf8From, uuidOf } from "../../data/bytes.ts";
import { dateOf, momentOf, spanOf, timeOf, type Unit, unitOf } from "../../data/moments.ts";
import { decimalOf, doubleOf, halfOf, singleOf } from "../../data/numbers.ts";
import type { Affinity } from "../../data/table.ts";
import type { Cell } from "../../data/values.ts";
import { say } from "../../words.ts";
import { type Flat, numberIn, textIn } from "./flat.ts";

/** How values lie in the file. What is nested has the layouts of the fields in it, too. */
export type Layout =
    | { readonly kind: "nothing" | "bits" | "struct" | "runs" }
    /** Each has the same number of bytes. */
    | { readonly kind: "fixed"; readonly width: number; readonly cellOf: (view: DataView, at: number) => Cell }
    /** One is behind the other, and the places between them stand before, each with so many bytes. */
    | { readonly kind: "bytes"; readonly width: 4 | 8; readonly cellOf: (bytes: Uint8Array) => Cell }
    /** Each has a place, and what is short stands there itself. */
    | { readonly kind: "views"; readonly cellOf: (bytes: Uint8Array) => Cell }
    /** The items of all lists follow one another, with the places between the lists as for bytes. */
    | { readonly kind: "list" | "map"; readonly width: 4 | 8 }
    /** Each list has a place in the items, and a length. */
    | { readonly kind: "listViews"; readonly width: 4 | 8 }
    | { readonly kind: "fixedList"; readonly length: number }
    /** Each value is in one of the fields inside, which have these numbers. */
    | { readonly kind: "union"; readonly isDense: boolean; readonly numbers: readonly number[] };

export type Kind = {
    /** What the person reads as the type. */
    readonly type: string;
    readonly affinity: Affinity;
    readonly layout: Layout;
};

const TEXT = { type: "string", affinity: "text" } as const;
const BINARY = { type: "binary", affinity: "blob" } as const;

/** The types without other fields in them, by their numbers in the format. */
export function kindOf(number: number, type: Flat): Kind {
    switch (number) {
        case 1:
            return { type: "null", affinity: "none", layout: { kind: "nothing" } };
        case 2:
            return integer(numberIn(type, 0, 4), numberIn(type, 1, 1) !== 0);
        case 3:
            return known(FLOATS, numberIn(type, 0, 2));
        case 4:
            return { ...BINARY, layout: { kind: "bytes", width: 4, cellOf: copyOf } };
        case 5:
            return { ...TEXT, layout: { kind: "bytes", width: 4, cellOf: utf8From } };
        case 6:
            return { type: "bool", affinity: "boolean", layout: { kind: "bits" } };
        case 7:
            return decimal(numberIn(type, 0, 4), numberIn(type, 1, 4), numberIn(type, 2, 4, 128) / 8);
        case 8:
            return numberIn(type, 0, 2, 1) === 0 ? DAY : LONG_DAY;
        case 9:
            return time(unitOf(numberIn(type, 0, 2, 1)), numberIn(type, 1, 4, 32) / 8);
        case 10:
            return moment(unitOf(numberIn(type, 0, 2)), textIn(type, 1));
        case 11:
            return known(SPANS, numberIn(type, 0, 2));
        case 15:
            return fixedBytes(numberIn(type, 0, 4));
        case 18:
            return { ...integer(64, true), type: `duration (${unitOf(numberIn(type, 0, 2, 1)).name})` };
        case 19:
            return { ...BINARY, layout: { kind: "bytes", width: 8, cellOf: copyOf } };
        case 20:
            return { ...TEXT, layout: { kind: "bytes", width: 8, cellOf: utf8From } };
        case 23:
            return { ...BINARY, layout: { kind: "views", cellOf: copyOf } };
        case 24:
            return { ...TEXT, layout: { kind: "views", cellOf: utf8From } };
        default:
            throw new Error(say("One of its columns has a type that isn't known here"));
    }
}

/** The one with this number in the format, if there is one. */
function known<Of>(all: readonly Of[], number: number): Of {
    if (number in all) return all[number];
    throw broken();
}

/** A kind whose values have so many bytes each. */
function fixed(type: string, affinity: Affinity, width: number, cellOf: (view: DataView, at: number) => Cell): Kind {
    return { type, affinity, layout: { kind: "fixed", width, cellOf } };
}

export function integer(bits: number, isSigned: boolean): Kind {
    const cellOf = (view: DataView, at: number): bigint => {
        const whole = wholeAt(view, at, bits / 8);
        return isSigned ? whole : BigInt.asUintN(bits, whole);
    };
    return fixed(`${isSigned ? "" : "u"}int${bits}`, "integer", bits / 8, cellOf);
}

/** A whole number with a sign and any number of bytes, of which the lowest come first. */
function wholeAt(view: DataView, at: number, width: number): bigint {
    switch (width) {
        case 1:
            return BigInt(view.getInt8(at));
        case 2:
            return BigInt(view.getInt16(at, true));
        case 4:
            return BigInt(view.getInt32(at, true));
        case 8:
            return view.getBigInt64(at, true);
        default:
            return (wholeAt(view, at + 8, width - 8) << 64n) | view.getBigUint64(at, true);
    }
}

const FLOATS: readonly Kind[] = [
    fixed("half", "real", 2, (view, at) => halfOf(view.getUint16(at, true))),
    fixed("float", "real", 4, (view, at) => singleOf(view.getFloat32(at, true))),
    fixed("double", "real", 8, (view, at) => doubleOf(view.getFloat64(at, true))),
];

const decimal = (digits: number, behindPoint: number, width: number): Kind =>
    fixed(`decimal(${digits}, ${behindPoint})`, "numeric", width, (view, at) =>
        decimalOf(wholeAt(view, at, width), behindPoint),
    );

const DAY = fixed("date", "text", 4, (view, at) => dateOf(view.getInt32(at, true)));
// In milliseconds. Where there is no value, there can be any number, and not only one of whole days.
const LONG_DAY = fixed("date", "text", 8, (view, at) =>
    dateOf(Math.floor(Number(view.getBigInt64(at, true)) / 86_400_000)),
);

const time = ({ name, perSecond }: Unit, width: number): Kind =>
    fixed(`time (${name})`, "text", width, (view, at) => timeOf(Number(wholeAt(view, at, width)), perSecond));

/** With a time zone, the file has the time in UTC all the same. */
const moment = ({ name, perSecond }: Unit, zone: string): Kind =>
    fixed(`timestamp (${name}${zone ? ", UTC" : ""})`, "text", 8, (view, at) =>
        momentOf(view.getBigInt64(at, true), perSecond),
    );

/** Months, or days and milliseconds, or months, days and nanoseconds. */
const SPANS: readonly Kind[] = [
    fixed("interval", "text", 4, (view, at) => spanOf(view.getInt32(at, true), 0, 0n, 1)),
    fixed("interval", "text", 8, (view, at) =>
        spanOf(0, view.getInt32(at, true), BigInt(view.getInt32(at + 4, true)), 1e3),
    ),
    fixed("interval", "text", 16, (view, at) =>
        spanOf(view.getInt32(at, true), view.getInt32(at + 4, true), view.getBigInt64(at + 8, true), 1e9),
    ),
];

const bytesAt = ({ buffer, byteOffset }: DataView, at: number, width: number): Uint8Array =>
    new Uint8Array(buffer, byteOffset + at, width);

const fixedBytes = (width: number): Kind =>
    fixed(`binary(${width})`, "blob", width, (view, at) => copyOf(bytesAt(view, at, width)));

export const UUID = fixed("uuid", "text", 16, (view, at) => uuidOf(bytesAt(view, at, 16)));
