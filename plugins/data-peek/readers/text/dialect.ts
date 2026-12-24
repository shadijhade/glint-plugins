// Finds out how a table is written as a text, as nothing in such a file says it.

import { type Dialect, recordsIn, type Values } from "./records.ts";

/** What can stand between values. The first ones go before the others: nobody has a tab in each line by chance. */
const SEPARATORS = ["\t", ";", "|", ","];

/** A " that begins a value. */
const DOUBLE = /(?:^|[\t;|,]) *"/m;

/** Values between single quotes: there is a separator in one, or a line has no others. A single one can be a name. */
const SINGLE = /(?:^|[\t;|,])'[^'\r\n]*[\t;|,][^'\r\n]*'(?:[\t;|,]|$)|^'[^'\r\n]*'(?:[\t;|,]'[^'\r\n]*')+$/m;

/** The dialect of a file by its first lines. `isAll` says that there are no others. */
export function dialectOf(lines: string, isAll: boolean, type: string): Dialect {
    const quote = SINGLE.test(lines) && !DOUBLE.test(lines) ? "'" : '"';
    const end = lines.includes("\r") && !lines.includes("\n") ? "\r" : "\n";
    // A \ before the last quote of a value mostly belongs to a path, as in "C:\Data\".
    const isLikely = new RegExp(`\\\\${quote}[^\\t;|,\\r\\n]`).test(lines);
    const escapes = lines.includes(`\\${quote}`) ? [isLikely, !isLikely] : [false];
    const tried = (separator: string, hasEscapes: boolean) => {
        const dialect: Dialect = { separator, quote, hasEscapes, end };
        return { dialect, ...usualIn(rowsOf(lines, dialect, isAll)) };
    };

    // The best one has the same number of values in most rows. Where two are as good, the first one is.
    const all = escapes.flatMap((hasEscapes) => SEPARATORS.map((separator) => tried(separator, hasEscapes)));
    const best = all
        .filter(({ length }) => length > 1)
        .sort((a, b) => b.share - a.share)
        .at(0);
    if (!best) return { separator: type === "tsv" ? "\t" : ",", quote, hasEscapes: isLikely, end };
    // Some people write a space after each comma.
    const spaced = tried(`${best.dialect.separator} `, best.dialect.hasEscapes);
    return spaced.length === best.length && spaced.share === best.share ? spaced.dialect : best.dialect;
}

/** The rows of a text. If the file goes on behind it, the last one is left out, unless it is the only one. */
function rowsOf(text: string, dialect: Dialect, isAll: boolean): Values[] {
    const rows = [...recordsIn(text, dialect, isAll)].flat();
    return rows.length > 0 || isAll ? rows : rowsOf(text, dialect, true);
}

/** How many values most rows have, and which part of all rows that are. */
export function usualIn(rows: readonly Values[]): { length: number; share: number } {
    const counts = new Map<number, number>();
    for (const { length } of rows) counts.set(length, (counts.get(length) ?? 0) + 1);
    let usual = { length: 0, share: 0 };
    for (const [length, count] of counts) {
        if (count / rows.length > usual.share) usual = { length, share: count / rows.length };
    }
    return usual;
}
