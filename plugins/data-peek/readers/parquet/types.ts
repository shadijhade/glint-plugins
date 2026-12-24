// What the values of a Parquet column stand for. The file has only a few kinds of them, and says how they are meant.

import { copyOf, utf8From, uuidOf, viewOf } from "../../data/bytes.ts";
import { dateOf, momentOf, spanOf, timeOf, type Unit, unitOf } from "../../data/moments.ts";
import { decimalOf, doubleOf, halfOf, singleOf, wholeFrom } from "../../data/numbers.ts";
import type { Affinity } from "../../data/table.ts";
import type { Cell } from "../../data/values.ts";
import { numberIn, type Struct, structIn } from "./thrift.ts";

/** The kinds of values that a file has, by their numbers in the format. */
export const BOOLEAN = 0;
export const INT32 = 1;
export const INT64 = 2;
export const INT96 = 3;
export const FLOAT = 4;
export const DOUBLE = 5;
export const BYTES = 6;
export const FIXED_BYTES = 7;

/** A value as it stands in the file. */
export type Raw = boolean | number | bigint | Uint8Array;

export type Kind = {
    /** What the person reads as its type. */
    readonly type: string;
    readonly affinity: Affinity;
    readonly cellOf: (raw: Raw) => Cell;
};

/** What the description of a column says of its values. Newer files have a struct for it, and older ones a number. */
export function kindOf(element: Struct): Kind {
    const logical = structIn(element, 10);
    return (logical && fromLogical(logical)) ?? fromConverted(element) ?? fromPhysical(element);
}

function fromLogical(logical: Struct): Kind | undefined {
    const [number = 0] = logical.keys();
    const more: Struct = structIn(logical, number) ?? new Map();
    const [unit = 1] = structIn(more, 2)?.keys() ?? [];
    switch (number) {
        case 1:
            return TEXT;
        case 4:
            return ENUM;
        case 5:
            return decimal(numberIn(more, 2), numberIn(more, 1));
        case 6:
            return DATE;
        case 7:
            return time(unitOf(unit));
        case 8:
            return moment(unitOf(unit), more.get(1) === true);
        case 10:
            return integer(numberIn(more, 1) ?? 32, more.get(2) === true);
        case 12:
            return JSON_TEXT;
        case 14:
            return UUID;
        case 15:
            return HALF;
    }
}

function fromConverted(element: Struct): Kind | undefined {
    const number = numberIn(element, 6) ?? -1;
    switch (number) {
        case 0:
            return TEXT;
        case 4:
            return ENUM;
        case 5:
            return decimal(numberIn(element, 8), numberIn(element, 7));
        case 6:
            return DATE;
        case 7:
        case 8:
            return time(unitOf(number - 6));
        case 9:
        case 10:
            return moment(unitOf(number - 8), true);
        case 19:
            return JSON_TEXT;
        case 21:
            return SPAN;
    }
    // Whole numbers of 8, 16, 32 and 64 bits: first the four without a sign, and then the four with one.
    if (number >= 11 && number <= 18) return integer(8 << ((number - 11) % 4), number >= 15);
}

function fromPhysical(element: Struct): Kind {
    switch (numberIn(element, 1)) {
        case BOOLEAN:
            return { type: "bool", affinity: "boolean", cellOf: (raw) => raw === true };
        case INT32:
            return integer(32, true);
        case INT64:
            return integer(64, true);
        case INT96:
            return OLD_MOMENT;
        case FLOAT:
            return { type: "float", affinity: "real", cellOf: (raw) => singleOf(Number(raw)) };
        case DOUBLE:
            return { type: "double", affinity: "real", cellOf: (raw) => doubleOf(Number(raw)) };
        case FIXED_BYTES:
            return ofBytes(`binary(${numberIn(element, 2)})`, "blob", copyOf);
        default:
            return ofBytes("binary", "blob", copyOf);
    }
}

/** Something that is bytes in the file. */
const ofBytes = (type: string, affinity: Affinity, cellOf: (bytes: Uint8Array) => Cell): Kind => ({
    type,
    affinity,
    cellOf: (raw) => (raw instanceof Uint8Array ? cellOf(raw) : null),
});

const text = (type: string): Kind => ofBytes(type, "text", utf8From);
const TEXT = text("string");
const ENUM = text("enum");
const JSON_TEXT = text("json");

const UUID = ofBytes("uuid", "text", uuidOf);
const HALF = ofBytes("half", "real", (bytes) => halfOf(viewOf(bytes).getUint16(0, true)));

/** Months, days and milliseconds. */
const SPAN = ofBytes("interval", "text", (bytes) => {
    const view = viewOf(bytes);
    return spanOf(view.getUint32(0, true), view.getUint32(4, true), BigInt(view.getUint32(8, true)), 1000);
});

/** Nanoseconds of the day, and the days since the year -4712, of which 1970 is this one. */
const FIRST_DAY = 2_440_588;
const OLD_MOMENT = ofBytes("timestamp (ns)", "text", (bytes) => {
    const view = viewOf(bytes);
    const days = BigInt(view.getUint32(8, true) - FIRST_DAY);
    return momentOf(days * 86_400_000_000_000n + view.getBigUint64(0, true), 1e9);
});

const wholeOf = (raw: Raw): bigint => (raw instanceof Uint8Array ? wholeFrom(raw) : BigInt(raw));

const DATE: Kind = { type: "date", affinity: "text", cellOf: (raw) => dateOf(Number(raw)) };

const time = ({ name, perSecond }: Unit): Kind => ({
    type: `time (${name})`,
    affinity: "text",
    cellOf: (raw) => timeOf(Number(raw), perSecond),
});

const moment = ({ name, perSecond }: Unit, isUtc: boolean): Kind => ({
    type: `timestamp (${name}${isUtc ? ", UTC" : ""})`,
    affinity: "text",
    cellOf: (raw) => momentOf(wholeOf(raw), perSecond),
});

const decimal = (digits = 0, behindPoint = 0): Kind => ({
    type: `decimal(${digits}, ${behindPoint})`,
    affinity: "numeric",
    cellOf: (raw) => decimalOf(wholeOf(raw), behindPoint),
});

const integer = (bits: number, isSigned: boolean): Kind => ({
    type: `${isSigned ? "" : "u"}int${bits}`,
    affinity: "integer",
    // Without a sign, the highest bit is a part of the number.
    cellOf: isSigned ? wholeOf : (raw) => BigInt.asUintN(bits, wholeOf(raw)),
});
