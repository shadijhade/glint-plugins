// Reads Thrift's compact protocol, in which a Parquet file says what is in it. Its fields have numbers and no names.

import { utf8From, viewOf } from "../../data/bytes.ts";
import { broken } from "../../data/broken.ts";

export type Struct = ReadonlyMap<number, Value>;
type Value = boolean | number | Uint8Array | readonly Value[] | Struct;

/** Reads a struct, and gives where the bytes go on. */
export function readStruct(bytes: Uint8Array): { struct: Struct; end: number } {
    const view = viewOf(bytes);
    let at = 0;

    function byte(): number {
        at += 1;
        return view.getUint8(at - 1);
    }

    /** A number in groups of seven bits, the lowest first. */
    function whole(): number {
        let [number, factor] = [0, 1];
        for (;;) {
            const next = byte();
            number += (next & 127) * factor;
            if (next < 128) return number;
            factor *= 128;
        }
    }

    /** The numbers 0, 1, 2, 3 and 4 stand for 0, -1, 1, -2 and 2. */
    function signed(): number {
        const number = whole();
        return number % 2 ? -(number + 1) / 2 : number / 2;
    }

    function binary(): Uint8Array {
        const length = whole();
        at += length;
        if (at > bytes.length) throw broken();
        return bytes.subarray(at - length, at);
    }

    function list(): Value[] {
        const head = byte();
        const length = head >> 4 === 15 ? whole() : head >> 4;
        const values: Value[] = [];
        while (values.length < length) values.push(value(head & 15, true));
        return values;
    }

    /** Pairs of keys and values, one after the other. Parquet has none yet, and newer files may have some. */
    function map(): Value[] {
        const length = whole();
        const types = length ? byte() : 0;
        const values: Value[] = [];
        while (values.length < length * 2) values.push(value(types >> 4, true), value(types & 15, true));
        return values;
    }

    function struct(): Struct {
        const fields = new Map<number, Value>();
        let field = 0;
        for (let head = byte(); head !== 0; head = byte()) {
            // The number of a field is written as what it is above the last one, if that is less than 16.
            field = head >> 4 ? field + (head >> 4) : signed();
            fields.set(field, value(head & 15, false));
        }
        return fields;
    }

    /** A value of one of the format's types. In a field, the type already says whether it is true or false. */
    function value(type: number, isInList: boolean): Value {
        switch (type) {
            case 1:
            case 2:
                return isInList ? byte() === 1 : type === 1;
            case 3:
                return byte();
            case 4:
            case 5:
            case 6:
                return signed();
            case 7:
                at += 8;
                return view.getFloat64(at - 8, true);
            case 8:
                return binary();
            case 9:
            case 10:
                return list();
            case 11:
                return map();
            case 12:
                return struct();
            case 13:
                at += 16;
                return bytes.subarray(at - 16, at);
            default:
                throw broken();
        }
    }
    return { struct: struct(), end: at };
}

export function numberIn(struct: Struct, field: number): number | undefined {
    const value = struct.get(field);
    return typeof value === "number" ? value : undefined;
}

export function textIn(struct: Struct, field: number): string {
    const value = struct.get(field);
    return value instanceof Uint8Array ? utf8From(value) : "";
}

export function structIn(struct: Struct, field: number): Struct | undefined {
    const value = struct.get(field);
    return value instanceof Map ? value : undefined;
}

export function structsIn(struct: Struct, field: number): Struct[] {
    const value = struct.get(field);
    return Array.isArray(value) ? value.filter((one) => one instanceof Map) : [];
}
