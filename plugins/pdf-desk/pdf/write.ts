// Writes a document as a file. Most of its objects are packed together, and so is the table that says where they are:
// readers have known that since 2003.

import { say } from "../words.ts";
import { integerBytes, joined, latin, toBytes, type Bytes } from "./bytes.ts";
import type { Draft } from "./draft.ts";
import { packed } from "./filters.ts";
import { dictWith, isDict, isName, isRef, isStream, isText, nameOf, RefMap } from "./values.ts";
import type { Dict, Ref, Stream, Value } from "./values.ts";

/** What the table says of an object: where it is in the file, or in which pack and at which place there. */
type Row = readonly [kind: number, place: number, index: number];

/** The kinds of rows. The first row of the table is of no object. */
const [NONE, IN_FILE, IN_PACK] = [0, 1, 2];

/** The numbers that objects get in the file, in the order in which others lead to them. */
interface Numbers {
    /** The object of each number. There is none for what the writer adds itself. */
    readonly refs: (Ref | undefined)[];
    /** The number of the object that is written for a reference, if any is. */
    of(ref: Ref): number | undefined;
    add(): number;
}

/** How many objects go into a pack. */
const MOST_PACKED = 200;

/** The second line has bytes that no text has, so that nobody takes the file for one. */
const HEAD = "%PDF-1.7\n%\xe2\xe3\xcf\xd3\n";

/** What ends an object with a stream. */
const TAIL = "\nendstream\nendobj\n";

/** The bytes of the file, one part after another. */
export async function* written(draft: Draft): AsyncGenerator<Bytes> {
    for await (const piece of piecesOf(draft)) {
        if (typeof piece === "string") yield toBytes(piece);
        else yield* wholeOf(piece);
    }
}

/** How many bytes the file will have. */
export async function writtenSize(draft: Draft): Promise<number> {
    let size = 0;
    for await (const piece of piecesOf(draft)) size += typeof piece === "string" ? piece.length : await piece.size();
    return size;
}

/** What comes after one another in the file: texts with a byte in each character, and streams whose bytes go there. */
async function* piecesOf(draft: Draft): AsyncGenerator<string | Stream> {
    const numbers = numbersFor(draft);
    const trailer = new Map(draft.trailer);
    for (const value of trailer.values()) if (isRef(value)) numbers.of(value);
    const rows: Row[] = [[NONE, 0, 0]];
    let at = HEAD.length;
    yield HEAD;
    for await (const [number, stream] of streamsOf(draft, numbers, rows)) {
        rows[number] = [IN_FILE, at, 0];
        const [head, size] = [await headOf(number, stream, numbers), await stream.size()];
        yield head;
        yield stream;
        yield TAIL;
        at += head.length + size + TAIL.length;
    }
    const number = numbers.add();
    rows[number] = [IN_FILE, at, 0];
    trailer.set("ID", [draft.id, draft.version]);
    const table = await tableOf(rows, trailer, at);
    yield await headOf(number, table, numbers);
    yield table;
    yield `${TAIL}startxref\n${at}\n%%EOF\n`;
}

/** What stands before the bytes of a stream. */
async function headOf(number: number, stream: Stream, numbers: Numbers): Promise<string> {
    const dict = new Map([...stream.dict, ["Length", await stream.size()]]);
    return `${number} 0 obj\n${serialized(dict, numbers.of)}\nstream\n`;
}

/** The bytes of a stream. Its length stands before them already, and what comes behind has its place by that. */
async function* wholeOf(stream: Stream): AsyncGenerator<Bytes> {
    let left = await stream.size();
    for await (const part of stream.parts()) {
        left -= part.length;
        yield part;
    }
    if (left) throw new Error(say("A file has changed while it was read. Try it again"));
}

function numbersFor(draft: Draft): Numbers {
    const numbers = new RefMap<number>();
    // Nothing has the number 0.
    const refs: Numbers["refs"] = [undefined];
    function of(ref: Ref): number | undefined {
        const place = draft.placeOf(ref);
        if (!place) return undefined;
        let number = numbers.get(place);
        if (number === undefined) {
            number = refs.push(place) - 1;
            numbers.set(place, number);
        }
        return number;
    }
    return { refs, of, add: () => refs.push(undefined) - 1 };
}

/** What stands by itself in the file, with its number: the streams, and packs of the other objects, which it puts in `rows`. */
async function* streamsOf(
    draft: Draft,
    numbers: Numbers,
    rows: Row[],
): AsyncGenerator<[number: number, stream: Stream]> {
    const texts = new Map<number, string>();
    async function pack(): Promise<[number: number, stream: Stream]> {
        const number = numbers.add();
        for (const [index, inner] of [...texts.keys()].entries()) rows[inner] = [IN_PACK, number, index];
        const stream = await packOf(texts);
        texts.clear();
        return [number, stream];
    }
    // There get to be more of them on the way, as each object can lead to others.
    for (let number = 1; number < numbers.refs.length; number += 1) {
        const ref = numbers.refs[number];
        if (!ref) continue;
        const value = await draft.valueOf(ref);
        if (isStream(value)) yield [number, value];
        else texts.set(number, serialized(value, numbers.of));
        if (texts.size === MOST_PACKED) yield await pack();
    }
    if (texts.size) yield await pack();
}

/** A stream with objects in it. Before them stand their numbers, and where each begins. */
function packOf(texts: ReadonlyMap<number, string>): Promise<Stream> {
    let at = 0;
    const heads = [...texts].map(([number, text]) => {
        const head = `${number} ${at} `;
        at += text.length + 1;
        return head;
    });
    const head = heads.join("");
    const dict = dictWith({ Type: nameOf("ObjStm"), N: texts.size, First: head.length });
    return packed(dict, toBytes(head + [...texts.values()].join("\n")));
}

/** The table of where each object is. It has the trailer in it, and stands `at` this place itself. */
function tableOf(rows: Row[], trailer: Dict, at: number): Promise<Stream> {
    const width = Math.ceil(Math.log2(at + 1) / 8);
    const bytes = rows.map(([kind, place, index]) => [
        Uint8Array.of(kind),
        integerBytes(place, width),
        Uint8Array.of(index),
    ]);
    const about = dictWith({ Type: nameOf("XRef"), Size: rows.length, W: [1, width, 1] });
    return packed(new Map([...trailer, ...about]), joined(bytes.flat()));
}

/** `value` as it stands in the file, as a text with a byte in each character. */
export function serialized(value: Value, numberOf: (ref: Ref) => number | undefined): string {
    if (value === null || typeof value === "boolean") return String(value);
    if (typeof value === "number") return numeral(value);
    if (isText(value)) return `(${latin(value).replace(/[\\()\r]/g, (sign) => (sign === "\r" ? "\\r" : `\\${sign}`))})`;
    if (Array.isArray(value)) return `[${value.map((item) => serialized(item, numberOf)).join(" ")}]`;
    if (isName(value)) return named(value.name);
    if (isRef(value)) {
        const number = numberOf(value);
        return number === undefined ? "null" : `${number} 0 R`;
    }
    if (!isDict(value))
        throw new TypeError("A stream is an object of its own, and only a reference to it can be in others");
    // A key without a value is the same as none.
    const entries = [...value].filter(([, item]) => item !== null);
    return `<<${entries.map(([key, item]) => `${named(key)} ${serialized(item, numberOf)}`).join("")}>>`;
}

/** A number without an exponent, which PDF doesn't know. */
function numeral(number: number): string {
    const text = String(number);
    if (!text.includes("e")) return text;
    return Math.abs(number) < 1 ? number.toFixed(10).replace(/\.?0+$/, "") : String(BigInt(number));
}

/** A name with all in it as a number that could end it. */
function named(name: string): string {
    const plain = name.replace(
        /[^!-~]|[()<>[\]{}/%#]/g,
        (sign) => `#${sign.charCodeAt(0).toString(16).padStart(2, "0")}`,
    );
    return `/${plain}`;
}
