// Goes through the tokens of a question, for what reads its expressions and its queries.

import { say } from "../words.ts";
import { Mistake } from "./mistake.ts";
import { type Token, tokensOf } from "./tokens.ts";

/** Words that begin or join parts of a question. As names they need quotes. */
const RESERVED = new Set(
    (
        "ALL AND AS BETWEEN CASE CAST COLLATE DISTINCT ELSE ESCAPE EXCEPT EXISTS FROM GROUP HAVING IN INTERSECT INTO IS " +
        "ISNULL JOIN LIMIT NOT NOTNULL NULL ON OR ORDER SELECT THEN UNION USING VALUES WHEN WHERE"
    ).split(" "),
);

/** How many brackets, signs, NOT and CASE can stand in one another. */
const DEEPEST = 100;

/**
 * How many values or tables can stand in a row, as in `1 + 1 + 1`, and how many queries. SQLite has these limits too.
 */
const MOST_VALUES = 1000;
export const MOST_QUERIES = 500;

/** Refuses a row of parts that is too long. */
export function checkLength(length: number, at: number, most = MOST_VALUES): void {
    if (length > most) throw new Mistake(at, say("More than {n} parts stand in a row here", { n: most }));
}

/** A name between quotes, as every name can stand in a question. */
const quoted = (name: string): string => `"${name.replaceAll('"', '""')}"`;

/** A name as somebody would write it: between quotes only where it needs them. */
export const asWritten = (name: string): string =>
    /^[\p{L}_][\p{L}\p{M}\p{N}_]*$/u.test(name) && !RESERVED.has(name.toUpperCase()) ? name : quoted(name);

export type Cursor = ReturnType<typeof cursorOver>;

export function cursorOver(question: string) {
    const tokens = tokensOf(question);
    let index = 0;
    let depth = 0;

    /** The next token, or the one that stands so many behind it. */
    const peek = (ahead = 0): Token => tokens[Math.min(index + ahead, tokens.length - 1)];

    function next(): Token {
        const token = peek();
        index += 1;
        return token;
    }

    /** Goes on if the next tokens are these words or signs. */
    function takes(...keys: string[]): boolean {
        const areThere = keys.every((key, ahead) => peek(ahead).key === key);
        if (areThere) index += keys.length;
        return areThere;
    }

    /** The mistake that something is missing here: at the end of the question, or before what stands there instead. */
    function missing(atEnd: string, before: (found: string) => string): Mistake {
        const { kind, at, end } = peek();
        return new Mistake(at, kind === "end" ? atEnd : before(question.slice(at, end)));
    }

    function expects(key: string): void {
        if (takes(key)) return;
        throw missing(say("“{sign}” is missing at the end", { sign: key }), (found) =>
            say("“{sign}” is missing before “{found}”", { sign: key, found }),
        );
    }

    /** Whether a name can stand here. */
    function isName(ahead = 0): boolean {
        const { kind, key } = peek(ahead);
        return kind === "name" || (kind === "word" && !RESERVED.has(key));
    }

    function name(): string {
        if (isName()) return next().text;
        const { kind, at, text } = peek();
        if (kind === "word") {
            throw new Mistake(
                at,
                say('“{word}” is a word of SQL. A name like that stands between "…"', { word: text }),
            );
        }
        throw missing(say("A name is missing at the end"), (found) =>
            say("A name is missing before “{found}”", { found }),
        );
    }

    /** What `read` finds as a part of what is being read. */
    function deeper<Found>(read: () => Found): Found {
        depth += 1;
        if (depth > DEEPEST) {
            throw new Mistake(peek().at, say("More than {n} parts stand in one another here", { n: DEEPEST }));
        }
        const found = read();
        depth -= 1;
        return found;
    }

    /** What `read` finds between ( and ). */
    function inside<Found>(read: () => Found): Found {
        expects("(");
        const found = deeper(read);
        expects(")");
        return found;
    }

    /** What `read` finds between commas. */
    function list<Found>(read: () => Found): Found[] {
        const found = [read()];
        while (takes(",")) found.push(read());
        return found;
    }

    /** The question from a place in it up to where the last token ended. */
    const textFrom = (at: number): string => question.slice(at, tokens[index - 1].end);

    return { peek, next, takes, missing, expects, isName, name, deeper, inside, list, textFrom };
}
