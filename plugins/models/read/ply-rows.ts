// The rows of a PLY: the numbers of one point or one face after another, whether they stand there as text or as bytes.

import type { Item } from "glint";
import type { Pause } from "../pause.ts";
import type { Element, Head } from "./ply-head.ts";
import { joined, linesOf, Words } from "./text.ts";

/** The numbers of a row, each where its property stands in the head. Those of a list are in `lists`. */
export interface Row {
    readonly values: Float64Array;
    readonly lists: readonly number[][];
}

export class Rows {
    readonly #parts: AsyncIterator<Uint8Array>;
    readonly #isText: boolean;
    readonly #isLittle: boolean;
    #words = new Words(new Uint8Array(0));
    #view: DataView = new DataView(new ArrayBuffer(0));

    constructor(item: Item, { written, size }: Head, pause: Pause) {
        this.#isText = written === "ascii";
        this.#isLittle = written === "binary_little_endian";
        this.#parts = this.#isText ? linesOf(item, pause, size) : partsOf(item, pause, size);
    }

    /** Reads the rows of the next `element`, and has `take` look at each. It says whether all of them were there. */
    async each({ count, properties }: Element, take: (row: Row) => void): Promise<boolean> {
        const row = { values: new Float64Array(properties.length), lists: properties.map(() => []) };
        const read = this.#isText ? this.#readText : this.#readBytes;
        for (let left = count; left > 0; left -= 1) {
            while (!read.call(this, properties, row)) if (!(await this.#readMore())) return false;
            take(row);
        }
        return true;
    }

    /** Reads one row of a text. It is false when there is none left in what has been read of the file. */
    #readText(properties: Element["properties"], { values, lists }: Row): boolean {
        const words = this.#words;
        while (!words.isAtEnd && words.isAtLineEnd) words.nextLine();
        if (words.isAtEnd) return false;
        for (let number = 0; number < properties.length; number += 1) {
            if (!properties[number].length) {
                values[number] = words.number();
                continue;
            }
            const list = lists[number];
            list.length = 0;
            for (let left = words.number(); left > 0 && !words.isAtLineEnd; left -= 1) list.push(words.number());
        }
        words.nextLine();
        return true;
    }

    /** The same with bytes. What isn't there as a whole is read again once there is more. */
    #readBytes(properties: Element["properties"], { values, lists }: Row): boolean {
        const view = this.#view;
        const isLittle = this.#isLittle;
        let at = this.#words.at;
        for (let number = 0; number < properties.length; number += 1) {
            const { kind, length } = properties[number];
            if (at + (length ?? kind).size > view.byteLength) return false;
            if (!length) {
                values[number] = kind.read(view, at, isLittle);
                at += kind.size;
                continue;
            }
            const count = Math.max(0, length.read(view, at, isLittle));
            at += length.size;
            if (at + count * kind.size > view.byteLength) return false;
            const list = lists[number];
            list.length = count;
            for (let entry = 0; entry < count; entry += 1, at += kind.size) list[entry] = kind.read(view, at, isLittle);
        }
        this.#words.at = at;
        return true;
    }

    async #readMore(): Promise<boolean> {
        const { done, value } = await this.#parts.next();
        if (done) return false;
        const rest = this.#words.bytes.subarray(this.#words.at);
        const bytes = rest.length > 0 ? joined(rest, value) : value;
        this.#words = new Words(bytes);
        this.#view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
        return true;
    }
}

async function* partsOf(item: Item, pause: Pause, from: number): AsyncGenerator<Uint8Array> {
    let done = from;
    for await (const part of item.stream(from)) {
        done += part.length;
        await pause(done, item.size);
        yield part;
    }
}
