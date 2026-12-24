// Writes formats that are texts, such as OBJ, in parts that are neither too small nor too large.

import type { Floats } from "../model/model.ts";
import type { Pause } from "../pause.ts";

/** How long a part is at least, but for the last one. */
const LONG = 1 << 20;

/** Puts `lines` together to longer texts. `count` is about how many lines there are, to say how far it is. */
export async function* joinedLines(lines: Iterable<string>, count: number, pause: Pause): AsyncGenerator<string> {
    let text = "";
    let done = 0;
    for (const line of lines) {
        text += line;
        done += 1;
        if (text.length < LONG) continue;
        yield text;
        text = "";
        await pause(Math.min(done, count), count);
    }
    yield text;
}

/** Makes the texts of numbers that go up to `most`: as short as they can be with seven digits for that. */
export function numbersUpTo(most: number): (value: number) => string {
    const digits = Math.min(Math.max(6 - Math.floor(Math.log10(most || 1)), 0), 20);
    const scale = 10 ** digits;
    return (value) => {
        const text = String(Math.round(value * scale) / scale);
        // Not every program knows what 1e-7 is.
        return text.includes("e") ? value.toFixed(digits) : text;
    };
}

/** The largest of the `values`, however small they are below zero. */
export function mostOf(values: Floats): number {
    let most = 0;
    for (let at = 0; at < values.length; at += 1) most = Math.max(most, Math.abs(values[at]));
    return most;
}

/** A name in one word, as some programs end it at a blank. A \ at its end would join the next line to it. */
export const inOneWord = (name: string): string => name.trim().replaceAll(/[\s\\\p{Cc}]+/gu, "_");

const SIGNS: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

/** A text as it stands in XML. Some characters can't be there at all. */
export const inXml = (text: string): string =>
    text.replaceAll(/[\p{Cc}\p{Cs}\ufffe\uffff]+/gu, " ").replaceAll(/[&<>"]/g, (sign) => SIGNS[sign]);
