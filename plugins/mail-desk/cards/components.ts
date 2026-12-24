// What stands between "BEGIN:VCARD" and "END:VCARD", or the same of an event or a time zone.

import { type Bytes, bytesOf, joined, NEW_LINE } from "../bytes/bytes.ts";
import { textIn } from "../bytes/charsets.ts";
import { type Line, linesIn } from "./lines.ts";

export interface Component {
    /** In capital letters: "VCARD". */
    readonly name: string;
    readonly lines: readonly Line[];
    readonly components: readonly Component[];
    /** All of it as it stands in the file. */
    readonly bytes: Bytes;
}

/** A component whose end isn't read yet. */
interface Open {
    readonly name: string;
    readonly at: number;
    readonly lines: Line[];
    readonly components: Component[];
}

/** The most components in one another. A time zone in a calendar has the third one in it. */
const DEEPEST = 8;

/**
 * The components in a file, each of them when it ends. What is in one of the `wholes` belongs to that, and isn't given
 * by itself. So a calendar with thousands of events never has all of their lines in memory.
 */
export function* componentsIn(file: Bytes, wholes: readonly string[]): Generator<Component> {
    const bytes = withoutMark(file);
    const open: Open[] = [];
    const isInWhole = () => open.some(({ name }) => wholes.includes(name));

    /** Closes the components from the last one down to the one with this number, which ends at `end`. */
    function* close(number: number, end: number, isAtEnd: boolean): Generator<Component> {
        while (open.length > number) {
            const last = open[open.length - 1];
            open.length -= 1;
            const { name, at, lines, components } = last;
            const isClosed = isAtEnd && open.length === number;
            const part = bytes.subarray(at, end);
            const component = { name, lines, components, bytes: isClosed ? part : closed(part, name) };
            if (isInWhole()) open[open.length - 1].components.push(component);
            else yield component;
        }
    }

    for (const line of linesIn(bytes)) {
        const inner = open[open.length - 1];
        const name = line.value.trim().toUpperCase();
        const number = open.findLastIndex((one) => one.name === name);
        if (line.name === "BEGIN") {
            // Only in version 2.1 a contact can stand in another one. All others begin where somebody forgot the end.
            if (number >= 0 && inner.lines.at(-1)?.name !== "AGENT") yield* close(number, line.at, false);
            if (open.length < DEEPEST) open.push({ name, at: line.at, lines: [], components: [] });
        } else if (line.name === "END") {
            if (number >= 0) yield* close(number, line.end, true);
        } else inner?.lines.push(line);
    }
    yield* close(0, bytes.length, false);
}

/** A component with the end that is missing. */
function closed(bytes: Bytes, name: string): Bytes {
    const lineBreak = bytes.at(-1) === NEW_LINE ? "" : "\r\n";
    return joined([bytes, bytesOf(`${lineBreak}END:${name}\r\n`)]);
}

/** The file in UTF-8 and without the sign that says so at its start. Some phones wrote their contacts in UTF-16. */
function withoutMark(file: Bytes): Bytes {
    const [first, second, third] = file;
    if (first === 0xff && second === 0xfe) return bytesOf(textIn(file, "utf-16le"));
    if (first === 0xfe && second === 0xff) return bytesOf(textIn(file, "utf-16be"));
    return first === 0xef && second === 0xbb && third === 0xbf ? file.subarray(3) : file;
}
