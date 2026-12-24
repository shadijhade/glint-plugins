// Cuts a text into the rows of a table. Their values have a separator between them, and can stand in quotes.

import { tooLarge } from "../../data/broken.ts";
import { replaced } from "../../data/bytes.ts";
import { isEscaped } from "../../data/json.ts";
import { PIECE } from "../../data/table.ts";
import { LONGEST_ROW } from "./decode.ts";

/** How a table is written as a text. */
export type Dialect = {
    /** What stands between two values: "," or, if there is always a space behind it, ", ". */
    readonly separator: string;
    readonly quote: '"' | "'";
    /** Whether a \ stands before a quote in a value. Else there are two quotes for one. */
    readonly hasEscapes: boolean;
    /** What stands at the end of a line. Before "\n" there can be a "\r", too. */
    readonly end: "\n" | "\r";
};

/** The values of a row. Where nothing is, it is `null`, and where only quotes are, it is an empty text. */
export type Values = readonly (string | null)[];

/** With more characters than this behind it, a quote is one that somebody has typed, and doesn't begin a value. */
const LONGEST = 2 ** 23;

export async function* recordsOf(texts: AsyncIterable<string>, dialect: Dialect): AsyncGenerator<Values[]> {
    let rest = "";
    let least = 0;
    for await (const text of texts) {
        rest += text;
        if (rest.length < least) continue;
        const end: number = yield* recordsIn(rest, dialect, false);
        rest = rest.slice(end);
        if (rest.length > LONGEST_ROW) throw tooLarge();
        // Where a row is longer than a part, only twice as much of it is worth another look.
        least = Math.min(2 * rest.length, LONGEST_ROW);
    }
    yield* recordsIn(rest, dialect, true);
}

/** The rows in a text, in pieces. It returns where the first one begins that isn't complete. */
export function* recordsIn(text: string, dialect: Dialect, isLast: boolean): Generator<Values[], number> {
    const { separator, quote, end } = dialect;
    const read = readerOf(text, dialect, isLast);
    let piece: Values[] = [];
    let at = 0;
    let nextQuote = text.indexOf(quote);
    while (at < text.length) {
        const found = text.indexOf(end, at);
        if (found < 0 && !isLast) break;
        const lineEnd = found < 0 ? text.length : found;
        if (nextQuote >= 0 && nextQuote < at) nextQuote = text.indexOf(quote, at);
        if (nextQuote < 0 || nextQuote >= lineEnd) {
            const line = text.slice(at, text[lineEnd - 1] === "\r" ? lineEnd - 1 : lineEnd);
            // An empty line isn't a row.
            if (line) piece.push(line.split(separator).map(orNothing));
            at = lineEnd + 1;
        } else {
            const record = read(at);
            if (!record) break;
            piece.push(record.values);
            at = record.end;
        }
        if (piece.length === PIECE) {
            yield piece;
            piece = [];
        }
    }
    if (piece.length) yield piece;
    return Math.min(at, text.length);
}

const orNothing = (value: string): string | null => value || null;

/** Reads a row in which there are quotes. It gives nothing if the text ends within the row and goes on elsewhere. */
type Reader = (begin: number) => { values: Values; end: number } | undefined;

function readerOf(text: string, { separator, quote, hasEscapes, end }: Dialect, isLast: boolean): Reader {
    const stop = `${separator.replace(/[^\w\s]/, "\\$&")}|\r?${end}|$`;
    const value = new RegExp(`[^]*?(?=${stop})`, "y");
    const beginning = new RegExp(` *${quote}`, "y");
    const ending = new RegExp(` *(?=${stop})`, "y");
    /** Where the pattern ends that begins at a place, or -1. */
    const endOf = (pattern: RegExp, at: number) => {
        pattern.lastIndex = at;
        return pattern.test(text) ? pattern.lastIndex : -1;
    };

    /** Before this place, no quote ends a value, but for one that stands at the value's own beginning. */
    let seen = 0;

    /**
     * The quote that ends a value, and where the value's place ends. A quote in the middle of a text is only a quote.
     */
    function closeOf(start: number): { close: number; next: number } | undefined {
        let close = text.indexOf(quote, start);
        while (close >= 0 && close - start < LONGEST) {
            const isAtBeginning = close === start || text[close - 1] === quote;
            if (close < seen && !isAtBeginning) {
                close = seen;
                continue;
            }
            const isPart = hasEscapes && isEscaped(text, close);
            const isDouble = !isPart && text[close + 1] === quote;
            const next = isPart || isDouble ? -1 : endOf(ending, close + 1);
            if (next >= 0) return { close, next };
            close = text.indexOf(quote, close + (isDouble ? 2 : 1));
        }
        seen = close < 0 ? Infinity : close;
    }

    function plain(value: string): string {
        const all = value.includes(quote) ? replaced(value, quote + quote, quote) : value;
        return hasEscapes ? all.replace(/\\(["'\\])/g, "$1") : all;
    }

    return (begin) => {
        const values: (string | null)[] = [];
        for (let at = begin; ;) {
            const start = endOf(beginning, at);
            const found = start < 0 ? undefined : closeOf(start);
            if (start >= 0 && !found && !isLast && text.length - start < LONGEST) return undefined;
            const next = found ? found.next : endOf(value, at);
            values.push(found ? plain(text.slice(start, found.close)) : text.slice(at, next) || null);
            if (next === text.length) return isLast ? { values, end: next } : undefined;
            if (!text.startsWith(separator, next)) return { values, end: text.indexOf(end, next) + 1 };
            at = next + separator.length;
        }
    };
}
