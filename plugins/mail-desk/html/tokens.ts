// Takes HTML apart into tags and texts. It goes from the start to the end once, whatever a stranger has written there.

import { named } from "./entities.ts";

export type Attributes = ReadonlyMap<string, string>;

export type Token =
    | { readonly kind: "text"; readonly text: string }
    | { readonly kind: "open"; readonly name: string; readonly attributes: Attributes; readonly isClosed: boolean }
    | { readonly kind: "close"; readonly name: string };

/** What stands in these is no text for a person, and no HTML. */
const RAW = ["script", "style", "title", "textarea", "xmp", "noembed", "noframes"];

/** The most attributes that are kept of a tag. */
const MOST_ATTRIBUTES = 64;

export function* tokensIn(html: string): Generator<Token> {
    let at = 0;
    while (at < html.length) {
        const open = html.indexOf("<", at);
        const end = open < 0 ? html.length : open;
        if (end > at) yield { kind: "text", text: named(html.slice(at, end)) };
        if (open < 0) return;
        const next = html[open + 1] ?? "";
        if (/[a-z]/i.test(next)) {
            const tag = tagAt(html, open + 1);
            yield tag.token;
            at = RAW.includes(tag.token.name) ? endOfRaw(html, tag.token.name, tag.end) : tag.end;
        } else if (next === "/") {
            const name = /[a-z][^\s/>]{0,40}/iy;
            name.lastIndex = open + 2;
            const [found] = name.exec(html) ?? [];
            if (found) yield { kind: "close", name: found.toLowerCase() };
            at = behind(html, ">", open);
        } else if (next === "!" || next === "?") {
            at = html.startsWith("<!--", open) ? behind(html, "-->", open + 2) : behind(html, ">", open);
        } else {
            yield { kind: "text", text: "<" };
            at = open + 1;
        }
    }
}

/** Where the text goes on behind the next `sign`, or its end. */
function behind(html: string, sign: string, from: number): number {
    const at = html.indexOf(sign, from);
    return at < 0 ? html.length : at + sign.length;
}

function endOfRaw(html: string, name: string, from: number): number {
    const close = new RegExp(`</${name}[\\s/>]`, "gi");
    close.lastIndex = from;
    return close.exec(html)?.index ?? html.length;
}

/** The tag whose name begins at `from`, and where the text goes on behind it. */
function tagAt(html: string, from: number): { token: Token & { kind: "open" }; end: number } {
    const attributes = new Map<string, string>();
    let at = endOfWord(html, from, /[\s/>]/);
    const name = html.slice(from, at).toLowerCase();
    let isClosed = false;
    while (at < html.length && html[at] !== ">") {
        if (/[\s/]/.test(html[at])) {
            isClosed = html[at] === "/" && html[at + 1] === ">";
            at += 1;
            continue;
        }
        // A "=" at the start belongs to the name, however strange that is.
        const end = endOfWord(html, at + 1, /[\s/>=]/);
        const key = html.slice(at, end).toLowerCase();
        const value = valueAt(html, end);
        if (attributes.size < MOST_ATTRIBUTES && !attributes.has(key)) attributes.set(key, named(value.text));
        at = value.end;
    }
    return { token: { kind: "open", name, attributes, isClosed }, end: at + 1 };
}

/** What stands behind the "=" of an attribute, if there is one. */
function valueAt(html: string, from: number): { text: string; end: number } {
    const equals = skipSpaces(html, from);
    if (html[equals] !== "=") return { text: "", end: from };
    const at = skipSpaces(html, equals + 1);
    const quote = html[at];
    if (quote !== '"' && quote !== "'") {
        const end = endOfWord(html, at, /[\s>]/);
        return { text: html.slice(at, end), end };
    }
    const end = html.indexOf(quote, at + 1);
    // Where the second quote is missing, the tag still ends somewhere.
    const last = end < 0 ? endOfWord(html, at, />/) : end;
    return { text: html.slice(at + 1, last), end: end < 0 ? last : last + 1 };
}

function endOfWord(html: string, from: number, ends: RegExp): number {
    let at = from;
    while (at < html.length && !ends.test(html[at])) at += 1;
    return at;
}

function skipSpaces(html: string, from: number): number {
    let at = from;
    while (/\s/.test(html[at] ?? "")) at += 1;
    return at;
}
