// Finds the values in a JSON file that are rows of a table. Only the one that it is at has to be in memory.

import { broken, tooLarge } from "../../data/broken.ts";
import { endOfValue, skipSpace, textFrom } from "../../data/json.ts";
import { PIECE } from "../../data/table.ts";
import { say } from "../../words.ts";
import { LONGEST_ROW } from "./decode.ts";

type Found = {
    /** The names that lead to the array in which the value is. */
    readonly path: string;
    /** The value as it stands in the file. It is empty where a line isn't JSON. */
    readonly json: string;
    /** The number of a line that isn't JSON. */
    readonly badLine?: number;
};

/** The part of the file that is in memory, where in it the reading is, and how many lines there were before it. */
type Input = { text: string; at: number; linesBefore: number; isAtEnd: boolean };

/** Goes through a file. Where it needs more of the text to go on, it gives nothing. */
export type Walk = (input: Input) => Generator<Found | undefined, void>;

/** Stands between the names of a path. */
export const BELOW = "\0";

/** All values that `walk` finds in a text, in pieces. */
export async function* foundIn(texts: AsyncIterable<string>, walk: Walk): AsyncGenerator<Found[]> {
    const input: Input = { text: "", at: 0, linesBefore: 0, isAtEnd: false };
    const walking = walk(input);
    let least = 0;
    for await (const text of texts) {
        input.text += text;
        if (input.text.length < least) continue;
        yield* piecesOf(walking);
        input.linesBefore = lineAt(input) - 1;
        input.text = input.text.slice(input.at);
        input.at = 0;
        if (input.text.length > LONGEST_ROW) throw tooLarge();
        // Where a value is longer than a part, only twice as much of it is worth another look.
        least = Math.min(2 * input.text.length, LONGEST_ROW);
    }
    input.isAtEnd = true;
    yield* piecesOf(walking);
}

function* piecesOf(walking: Generator<Found | undefined, void>): Generator<Found[]> {
    let piece: Found[] = [];
    for (let found = walking.next().value; found; found = walking.next().value) {
        if (piece.push(found) < PIECE) continue;
        yield piece;
        piece = [];
    }
    if (piece.length) yield piece;
}

/** The number of the line that the reading is at. */
function lineAt({ text, at, linesBefore }: Input): number {
    let line = linesBefore + 1;
    for (let end = text.indexOf("\n"); end >= 0 && end < at; end = text.indexOf("\n", end + 1)) line += 1;
    return line;
}

/** Each line is a value of its own, so that a broken one leaves the others as they are. */
export function* lines(input: Input): Generator<Found | undefined, void> {
    for (;;) {
        const end = input.text.indexOf("\n", input.at);
        if (end < 0 && !input.isAtEnd) {
            yield undefined;
            continue;
        }
        const line = input.text.slice(input.at, end < 0 ? input.text.length : end).trim();
        const json = line && checked(line);
        if (line) yield json ? { path: "", json } : { path: "", json: "", badLine: lineAt(input) };
        if (end < 0) return;
        input.at = end + 1;
    }
}

/** One value stands behind the other, with any spaces and lines between them and in them. */
export function* values(input: Input): Generator<Found | undefined, void> {
    while (yield* next(input)) yield { path: "", json: yield* take(input) };
}

/** The file is one array, or an object with arrays in it, and their elements are the rows. */
export function elements(input: Input): Generator<Found | undefined, void> {
    return elementsIn(input, []);
}

function* elementsIn(input: Input, path: readonly string[]): Generator<Found | undefined, void> {
    const first = yield* next(input);
    if (first !== "{" && first !== "[") {
        yield* take(input);
        return;
    }
    const names = path.join(BELOW);
    const end = first === "[" ? "]" : "}";
    input.at += 1;
    for (let sign = yield* next(input); sign !== end; sign = yield* next(input)) {
        if (sign === ",") input.at += 1;
        else if (first === "[") yield { path: names, json: yield* take(input) };
        else {
            const name = textFrom(yield* take(input));
            if ((yield* next(input)) !== ":") throw notJson(input);
            input.at += 1;
            yield* elementsIn(input, [...path, name]);
        }
    }
    input.at += 1;
}

/** The next character that isn't a space. It is empty at the end of the file. */
function* next(input: Input): Generator<undefined, string> {
    for (;;) {
        input.at = skipSpace(input.text, input.at);
        if (input.at < input.text.length || input.isAtEnd) return input.text.charAt(input.at);
        yield undefined;
    }
}

/** The value that begins here. */
function* take(input: Input): Generator<undefined, string> {
    for (;;) {
        const end = endOfValue(input.text, input.at);
        if (end === input.text.length && !input.isAtEnd) {
            yield undefined;
            continue;
        }
        if (input.at === input.text.length) throw broken();
        const json = checked(input.text.slice(input.at, end));
        if (!json) throw notJson(input);
        input.at = end;
        return json;
    }
}

const notJson = (input: Input): Error => new Error(say("Line {line} isn't JSON", { line: lineAt(input) }));

/** The value itself, if it is JSON. Python writes `NaN` and `Infinity` too, which are nothing here. */
function checked(json: string): string | undefined {
    if (isJson(json)) return json;
    const known = json.replace(/"(?:[^"\\]|\\.)*"|-?\b(?:NaN|Infinity)\b/g, (found) =>
        found[0] === '"' ? found : "null",
    );
    return isJson(known) ? known : undefined;
}

function isJson(text: string): boolean {
    try {
        JSON.parse(text);
        return true;
    } catch {
        return false;
    }
}
