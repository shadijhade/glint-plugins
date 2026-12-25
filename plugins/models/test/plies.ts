// Writes PLY for the tests of it, as a text or as bytes, with any elements in it.

import { joined } from "./making.ts";

/** An element: its properties as they stand in the head, and its rows. A list stands in a row as a list. */
export interface Element {
    readonly properties: readonly string[];
    readonly rows: readonly (readonly (number | readonly number[])[])[];
}

type Written = "ascii" | "binary_little_endian" | "binary_big_endian";

/** Writes a number of a kind at the beginning of some bytes, of which it needs the first `size`. */
const KINDS: Record<string, { size: number; write(view: DataView, value: number, isLittle: boolean): void }> = {
    uchar: { size: 1, write: (view, value) => view.setUint8(0, value) },
    int8: { size: 1, write: (view, value) => view.setInt8(0, value) },
    ushort: { size: 2, write: (view, value, isLittle) => view.setUint16(0, value, isLittle) },
    int: { size: 4, write: (view, value, isLittle) => view.setInt32(0, value, isLittle) },
    uint32: { size: 4, write: (view, value, isLittle) => view.setUint32(0, value, isLittle) },
    float: { size: 4, write: (view, value, isLittle) => view.setFloat32(0, value, isLittle) },
    double: { size: 8, write: (view, value, isLittle) => view.setFloat64(0, value, isLittle) },
};

/** A PLY with these elements, whose comments stand in front of them. */
export function plyOf(elements: Record<string, Element>, written: Written = "ascii", comments: readonly string[] = []) {
    const head = Object.entries(elements).flatMap(([name, { properties, rows }]) => [
        `element ${name} ${rows.length}`,
        ...properties.map((property) => `property ${property}`),
    ]);
    const lines = ["ply", `format ${written} 1.0`, ...comments, ...head, "end_header\n"].join("\n");
    const rows = Object.values(elements).flatMap(({ properties, rows }) =>
        rows.map((row) =>
            written === "ascii" ? textOf(row) : bytesOf(row, properties, written === "binary_little_endian"),
        ),
    );
    return joined(new TextEncoder().encode(lines), ...rows);
}

const textOf = (row: Element["rows"][number]): Uint8Array =>
    new TextEncoder().encode(
        `${row.map((value) => (typeof value === "number" ? value : [value.length, ...value].join(" "))).join(" ")}\n`,
    );

function bytesOf(row: Element["rows"][number], properties: readonly string[], isLittle: boolean): Uint8Array {
    const numberOf = (kind: string, value: number) => {
        const bytes = new Uint8Array(KINDS[kind].size);
        KINDS[kind].write(new DataView(bytes.buffer), value, isLittle);
        return bytes;
    };
    const parts = row.flatMap((value, at) => {
        const [kind, length, entry] = properties[at].split(" ");
        if (typeof value === "number") return [numberOf(kind, value)];
        return [numberOf(length, value.length), ...value.map((one) => numberOf(entry, one))];
    });
    return joined(...parts);
}

export const PLACE = ["float x", "float y", "float z"];
export const FACE = ["list uchar int vertex_indices"];

/** A square and what stands behind the places of its points. */
export const square = (more: readonly number[] = []) => [
    [0, 0, 0, ...more],
    [4, 0, 0, ...more],
    [4, 3, 0, ...more],
    [0, 3, 0, ...more],
];

export const SQUARE: Record<string, Element> = {
    vertex: { properties: PLACE, rows: square() },
    face: { properties: FACE, rows: [[[0, 1, 2, 3]]] },
};
