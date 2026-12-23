// The boxes of ISO's formats, of which HEIC, AVIF and the raw files CR3 are made: each has a name, and others can be in it.

import { integerAt, latin, textOf } from "./bytes.ts";
import { partOf, type Source } from "./source.ts";

export interface Box {
    readonly name: string;
    /** Where it begins, and how many bytes it has with its length and its name. */
    readonly at: number;
    readonly length: number;
    readonly body: Source;
}

/** The boxes in `source` from `at` on. */
export async function* boxesIn(source: Source, at = 0): AsyncGenerator<Box> {
    while (at < source.size) {
        const head = await source.read(at, 16);
        const [short, name] = [integerAt(head, 0, 4), latin(head.subarray(4, 8))];
        // A length of 1 says that a longer number follows, and 0 that it is all that is left.
        const start = short === 1 ? 16 : 8;
        const length = short === 1 ? integerAt(head, 8, 8) : short || source.size - at;
        if (length < start || at + length > source.size) return;
        yield { name, at, length, body: partOf(source, at + start, length - start) };
        at += length;
    }
}

/** The first box with a name. */
export async function boxIn(source: Source, name: string, at = 0): Promise<Box | undefined> {
    for await (const box of boxesIn(source, at)) if (box.name === name) return box;
    return undefined;
}

/** Reads what is in a box, one thing after another. Behind its end, all numbers are 0. */
interface Cursor {
    /** A number of so many bytes. */
    number(length: number): number;
    /** The four letters that stand for something. */
    name(): string;
    /** A text that ends with 0. */
    text(): string;
}

export async function cursorIn(source: Source, start = 0): Promise<Cursor> {
    const bytes = await source.read(start, source.size);
    let at = 0;
    const next = (length: number) => bytes.subarray(at, (at += length));
    return {
        number: (length) => integerAt(next(length), 0, length),
        name: () => latin(next(4)),
        text: () => textOf(next(Math.max(0, bytes.indexOf(0, at) - at) + 1)),
    };
}
