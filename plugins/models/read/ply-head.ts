// The head of a PLY: which elements the file has, such as points and faces, and which numbers stand in each of them.

import type { Item } from "glint";
import { say } from "../words.ts";
import { CHAR, DOUBLE, FLOAT, INT, SHORT, UCHAR, UINT, USHORT, type Kind } from "./kinds.ts";
import { textOf } from "./text.ts";

export interface Head {
    /** How its numbers are written: as a text, or as bytes with the lowest or the highest one first. */
    readonly written: "ascii" | "binary_little_endian" | "binary_big_endian";
    readonly elements: readonly Element[];
    readonly comments: readonly string[];
    /** Where the numbers begin. */
    readonly size: number;
}

export interface Element {
    readonly name: string;
    readonly count: number;
    readonly properties: readonly Property[];
}

export interface Property {
    readonly name: string;
    readonly kind: Kind;
    /** What the number before a list is that says how long it is. Only a list has it. */
    readonly length?: Kind;
}

/** The kinds by both names that they have. */
const KINDS = new Map<string, Kind>([
    ["char", CHAR],
    ["int8", CHAR],
    ["uchar", UCHAR],
    ["uint8", UCHAR],
    ["short", SHORT],
    ["int16", SHORT],
    ["ushort", USHORT],
    ["uint16", USHORT],
    ["int", INT],
    ["int32", INT],
    ["uint", UINT],
    ["uint32", UINT],
    ["float", FLOAT],
    ["float32", FLOAT],
    ["double", DOUBLE],
    ["float64", DOUBLE],
]);

/** The most bytes that a head can have. */
const LONGEST = 1 << 18;

export async function headOf(item: Item): Promise<Head> {
    const bytes = await item.bytes(0, LONGEST);
    // One character for each byte, so that it is known at which byte the head ends.
    const text = new TextDecoder("latin1").decode(bytes);
    const end = /^[^\S\r\n]*end_header[^\S\r\n]*(\r\n|\r|\n)/m.exec(text);
    if (!text.startsWith("ply") || !end) throw new Error(say("It isn't a 3D model"));
    const elements: { name: string; count: number; properties: Property[] }[] = [];
    const comments: string[] = [];
    let written: Head["written"] = "ascii";
    for (const line of textOf(bytes.subarray(0, end.index)).split(/[\r\n]+/)) {
        const [key, ...words] = line.trim().split(/\s+/);
        if (key === "format") written = writingOf(words[0]);
        if (key === "comment" || key === "obj_info") comments.push(words.join(" "));
        // A broken file can say any number. There can't be more of something than the file has bytes.
        const count = Math.trunc(Math.min(Math.max(Number(words[1]) || 0, 0), item.size));
        if (key === "element") elements.push({ name: words[0], count, properties: [] });
        if (key === "property") elements.at(-1)?.properties.push(propertyOf(words));
    }
    return { written, elements, comments, size: end.index + end[0].length };
}

function writingOf(word: string): Head["written"] {
    if (word === "ascii" || word === "binary_little_endian" || word === "binary_big_endian") return word;
    throw unknown(word);
}

/** Such as "float x", or "list uchar int vertex_indices". */
function propertyOf(words: readonly string[]): Property {
    if (words[0] !== "list") return { kind: kindOf(words[0]), name: words[1] };
    return { length: kindOf(words[1]), kind: kindOf(words[2]), name: words[3] };
}

function kindOf(word: string): Kind {
    const kind = KINDS.get(word);
    if (!kind) throw unknown(word);
    return kind;
}

/** What is wrong with a `word` that has to say how numbers are written. Without one, the line ends before it. */
function unknown(word: string | undefined): Error {
    if (word === undefined) return new Error(say("It is broken and can't be read"));
    return new Error(say("Its numbers are written in a way that nobody knows: “{word}”", { word }));
}
