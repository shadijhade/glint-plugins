// Cuts a question into its words, names, numbers, texts and signs.

import { say } from "../words.ts";
import { Mistake } from "./mistake.ts";

export type Token = {
    readonly kind: "word" | "name" | "text" | "blob" | "number" | "sign" | "end";
    /** What it says. Names and texts are without their quotes here. */
    readonly text: string;
    /** A word in capitals, or a sign. It is empty for all else, as "select" in quotes is only a name. */
    readonly key: string;
    readonly at: number;
    readonly end: number;
};

const SPACE = /(?:\s|--[^\n]*|\/\*[^]*?(?:\*\/|$))+/y;
/** As in SQLite, all beyond ASCII can stand in a name, but for spaces and for quotes that mean something else. */
const WORD = /(?![\d$])(?:(?![\s‘’‚‛“”„´])[\w$\u0080-\u{10ffff}])+/uy;
const NUMBER = /0[xX][0-9a-fA-F]+|(?:\d(?:_?\d)*(?:\.(?:\d(?:_?\d)*)?)?|\.\d(?:_?\d)*)(?:[eE][+-]?\d+)?/y;
const BLOB = /[xX]'(?:[0-9a-fA-F]{2})*'/y;
const SIGN = /->>|->|\|\||<<|>>|<=|>=|<>|!=|==|[-+*/%(),.;=<>&|~]/y;

/** What quotes enclose, and which sign ends it. */
const QUOTES: Record<string, { readonly kind: "name" | "text"; readonly end: string }> = {
    "'": { kind: "text", end: "'" },
    '"': { kind: "name", end: '"' },
    "`": { kind: "name", end: "`" },
    "[": { kind: "name", end: "]" },
};

/** The tokens of a question. The last one is its end. */
export function tokensOf(question: string): Token[] {
    const tokens: Token[] = [];
    let at = 0;
    for (;;) {
        at += matchAt(SPACE, question, at)?.length ?? 0;
        const token = tokenAt(question, at);
        tokens.push(token);
        if (token.kind === "end") return tokens;
        at = token.end;
    }
}

function tokenAt(question: string, at: number): Token {
    const first = question[at];
    if (first === undefined) return { kind: "end", text: "", key: "", at, end: at };
    if (first in QUOTES) return quoted(question, at);

    const make = (kind: Token["kind"], text: string, key = "") => ({ kind, text, key, at, end: at + text.length });
    const blob = matchAt(BLOB, question, at);
    if (blob) return make("blob", blob);
    const word = matchAt(WORD, question, at);
    if (word) return make("word", word, word.toUpperCase());
    const number = matchAt(NUMBER, question, at);
    if (number) {
        const rest = matchAt(WORD, question, at + number.length);
        if (rest) throw new Mistake(at, say("“{text}” is neither a number nor a name", { text: number + rest }));
        return make("number", number);
    }
    const sign = matchAt(SIGN, question, at);
    if (sign) return make("sign", sign, sign);

    if ("‘’‚‛“”„´".includes(first)) {
        throw new Mistake(at, say("A text stands between straight quotes, as in 'Berlin'"));
    }
    if ("?:@$".includes(first)) {
        throw new Mistake(
            at,
            say("“{text}” stands for a value that is given later. Write the value itself", { text: first }),
        );
    }
    throw new Mistake(at, say("“{text}” means nothing here", { text: first }));
}

/** A name or a text in quotes. A quote that is written twice stands for itself. */
function quoted(question: string, at: number): Token {
    const { kind, end } = QUOTES[question[at]];
    let text = "";
    let from = at + 1;
    for (;;) {
        const to = question.indexOf(end, from);
        if (to < 0) throw new Mistake(at, say("What begins with {quote} here has no end", { quote: question[at] }));
        text += question.slice(from, to);
        if (end === "]" || question[to + 1] !== end) return { kind, text, key: "", at, end: to + 1 };
        text += end;
        from = to + 2;
    }
}

function matchAt(pattern: RegExp, question: string, at: number): string | undefined {
    pattern.lastIndex = at;
    return pattern.exec(question)?.[0];
}
