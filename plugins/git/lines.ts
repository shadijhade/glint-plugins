// Reads the lines of files out of what Git says of them, in whatever encoding they are.

import { type Item } from "glint";
import { stream } from "./git.ts";

const unicode = new TextDecoder("utf-8", { fatal: true });
const western = new TextDecoder("windows-1252");

/** The lines of what Git answers, up to about so many bytes. */
export async function linesOf(
    folder: Item | string,
    args: readonly string[],
    { codes, most = Infinity }: { codes?: readonly number[]; most?: number } = {},
): Promise<string[]> {
    const pieces = [];
    let length = 0;
    for await (const bytes of stream(folder, args, { codes })) {
        pieces.push(bytes);
        length += bytes.length;
        if (length > most) break;
    }
    return linesIn(await new Blob(pieces).bytes());
}

/**
 * The lines of a text, without what ends them. Each one is read by itself: when a file went from one encoding to another,
 * what Git says of that has both.
 */
function linesIn(bytes: Uint8Array): string[] {
    const lines = [];
    for (let at = 0; at < bytes.length;) {
        const end = bytes.indexOf(0x0a, at);
        const line = bytes.subarray(at, end < 0 ? bytes.length : end);
        lines.push(decoded(line).replace(/\r$/, ""));
        at += line.length + 1;
    }
    return lines;
}

/** A line in UTF-8 or, as in many old files on Windows, in the encoding of Western Europe. */
function decoded(line: Uint8Array): string {
    try {
        return unicode.decode(line);
    } catch {
        return western.decode(line);
    }
}
