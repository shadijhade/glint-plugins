// STL: triangles without anything else, as numbers of 32 bits or as a text.

import type { Item } from "glint";
import { Builder } from "../model/builder.ts";
import { packedColor } from "../model/colors.ts";
import type { About, Model } from "../model/model.ts";
import type { Pause } from "../pause.ts";
import { say } from "../words.ts";
import { programIn } from "./made-with.ts";
import { linesOf, textOf, Words } from "./text.ts";

/** The head of a binary file: 80 bytes with any text, and how many triangles there are. */
const HEAD = 84;

/** A triangle: which way it faces, its three points, and 16 bits that some programs have a color in. */
export const RECORD = 50;

/** How many triangles are read at once. */
const AT_ONCE = 80_000;

const [SMALL_F, SMALL_S, SMALL_V] = [102, 115, 118];

/** What a list that somebody has signed begins with, a few bytes on: the number that stands for signed data. */
const SIGNED = [0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x07, 0x02];

export async function readStl(item: Item, pause: Pause): Promise<Model> {
    const head = await item.bytes(0, 1 << 10);
    if (isText(head)) return readText(item, pause);
    const count = trianglesIn(head, item.size);
    if (count === undefined) throw new Error(whatElseIn(head) ?? say("It isn't a 3D model"));
    return readBinary(item, head, count, pause);
}

/** Whether a file that begins with `head` is a text. Some binary ones begin with "solid" too. */
export function isText(head: Uint8Array): boolean {
    const begin = textOf(head).trimStart().toLowerCase();
    return /^(solid|facet)\b/.test(begin) && /\b(facet|endsolid)\b/.test(begin) && !head.includes(0);
}

/** How many triangles a binary file has, or nothing when it isn't one. Some are cut off, and some don't say it. */
export function trianglesIn(head: Uint8Array, size: number): number | undefined {
    if (size < HEAD || whatElseIn(head)) return undefined;
    const view = new DataView(head.buffer, head.byteOffset);
    const told = view.getUint32(80, true);
    const there = Math.floor((size - HEAD) / RECORD);
    if (size === HEAD + RECORD * told) return told;
    if (there === 0) return undefined;
    // Something else has numbers of all sizes in the place of the first points.
    for (let at = HEAD; at < HEAD + 48; at += 4) {
        const number = Math.abs(view.getFloat32(at, true));
        if (!(number === 0 || (number > 1e-18 && number < 1e20))) return undefined;
    }
    return told === 0 ? there : Math.min(told, there);
}

/** Says what is in a file that has this name for something else, if that is known. */
function whatElseIn(head: Uint8Array): string | undefined {
    if (SIGNED.every((byte, at) => head[at + 4] === byte)) return say("It is a signed list of Windows, not a 3D model");
    if (/^STL\d\d\.\d\d$/.test(textOf(head.subarray(3, 11)))) return say("It has subtitles in it, not a 3D model");
    return undefined;
}

/** The bytes of the triangles in a file that has `count` of them, some at a time. */
export async function* recordsOf(item: Item, count: number, pause: Pause): AsyncGenerator<DataView> {
    for (let first = 0; first < count; first += AT_ONCE) {
        const bytes = await item.bytes(HEAD + first * RECORD, Math.min(AT_ONCE, count - first) * RECORD);
        await pause(HEAD + first * RECORD + bytes.length, item.size);
        yield new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    }
}

async function readBinary(item: Item, head: Uint8Array, count: number, pause: Pause): Promise<Model> {
    const builder = new Builder(count);
    const colorOf = colorsIn(head);
    for await (const view of recordsOf(item, count, pause)) {
        for (let at = 0; at + RECORD <= view.byteLength; at += RECORD) {
            const isAdded = builder.add(
                builder.point(
                    view.getFloat32(at + 12, true),
                    view.getFloat32(at + 16, true),
                    view.getFloat32(at + 20, true),
                ),
                builder.point(
                    view.getFloat32(at + 24, true),
                    view.getFloat32(at + 28, true),
                    view.getFloat32(at + 32, true),
                ),
                builder.point(
                    view.getFloat32(at + 36, true),
                    view.getFloat32(at + 40, true),
                    view.getFloat32(at + 44, true),
                ),
            );
            const color = colorOf(view.getUint16(at + 48, true));
            if (isAdded && color !== 0) builder.color(color, color, color);
        }
    }
    // Many programs say there what they are, in front of the first character that nobody can print.
    const [text] = textOf(head.subarray(0, 80)).split(/[^\x20-\x7e]|COLOR=/, 1);
    const name = /^\s*solid\b(.*)/i.exec(text)?.[1];
    return builder.finish(
        name === undefined ? { madeWith: programIn([text]) ?? (text.trim() || undefined) } : aboutBy(name),
    );
}

/** What the `name` behind "solid" says: which program has made the file, or what the model is called. */
function aboutBy(name: string): Pick<About, "title" | "madeWith"> {
    const madeWith = programIn([name]);
    return madeWith ? { madeWith } : { title: name.trim() || undefined };
}

/** What the 16 bits behind a triangle say of its color, or 0. Programs do that in two ways, and most of them don't. */
function colorsIn(head: Uint8Array): (bits: number) => number {
    // One character for each byte, so that it is known at which byte the color stands.
    const own = new TextDecoder("latin1").decode(head.subarray(0, 80)).indexOf("COLOR=");
    if (own < 0) return (bits) => (bits & 0x8000 ? packedColor(eight(bits >> 10), eight(bits >> 5), eight(bits)) : 0);
    const [red, green, blue] = head.subarray(own + 6);
    const ofAll = packedColor(red, green, blue);
    return (bits) => (bits & 0x8000 ? ofAll : packedColor(eight(bits), eight(bits >> 5), eight(bits >> 10)));
}

/** The five lowest bits of a number as eight. */
const eight = (bits: number): number => ((bits & 31) << 3) | ((bits & 31) >> 2);

async function readText(item: Item, pause: Pause): Promise<Model> {
    const builder = new Builder();
    const names: string[] = [];
    const corners = [0, 0, 0];
    let known = 0;
    for await (const bytes of linesOf(item, pause)) {
        const words = new Words(bytes);
        while (!words.isAtEnd) {
            const first = words.next() | 0x20;
            if (first === SMALL_V) {
                words.word();
                corners[known % 3] = builder.point(words.number(), words.number(), words.number());
                known += 1;
                if (known % 3 === 0) builder.add(corners[0], corners[1], corners[2]);
            } else if (first === SMALL_F) {
                known = 0;
            } else if (first === SMALL_S) {
                words.word();
                const name = words.rest();
                names.push(name);
                builder.beginPart(name);
            }
            words.nextLine();
        }
    }
    // Each of several has a name of its own, and the model has none.
    return builder.finish(names.length === 1 ? aboutBy(names[0]) : { madeWith: programIn(names) });
}
