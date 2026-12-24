// Encoded words, by which a head has more than ASCII in it (RFC 2047): "=?utf-8?Q?Caf=C3=A9?=".

import { type Bytes, bytesOf, joined } from "../bytes/bytes.ts";
import { textIn } from "../bytes/charsets.ts";
import { fromBase64, fromQuotedPrintable } from "../bytes/encodings.ts";

interface Word {
    readonly charset: string;
    readonly bytes: Bytes;
    /** Where the text goes on behind it. */
    readonly end: number;
}

/** The text with its encoded words as what they stand for. */
export function decoded(text: string): string {
    let plain = "";
    let done = 0;
    let end = 0;
    let words: Word[] = [];
    const flush = () => {
        // Many programs cut a character in two, one half in each of two words. So the bytes are joined first.
        if (words.length > 0) plain += textIn(joined(words.map(({ bytes }) => bytes)), words[0].charset);
        words = [];
    };
    for (let at = text.indexOf("=?"); at >= 0; at = text.indexOf("=?", Math.max(at + 2, done))) {
        end = endOfWord(text, at, end);
        // Without an end here, no word that begins later has one either.
        if (end < 0) break;
        const word = wordAt(text, at, end);
        if (!word) continue;
        const between = text.slice(done, at);
        // Spaces between two words are only there to keep them apart.
        if (words.length === 0 || between.trim()) {
            flush();
            plain += between;
        } else if (words[0].charset !== word.charset) flush();
        words.push(word);
        done = word.end;
    }
    flush();
    return plain + text.slice(done);
}

/** Where the "?=" of a word begins, which can't be before its third "?". It is the `last` one if that is far enough. */
function endOfWord(text: string, at: number, last: number): number {
    const encoding = text.indexOf("?", at + 2);
    const content = encoding < 0 ? -1 : text.indexOf("?", encoding + 1);
    if (content < 0) return -1;
    return last > content ? last : text.indexOf("?=", content + 1);
}

/** The word between `at` and the `end` of its content. */
function wordAt(text: string, at: number, end: number): Word | undefined {
    const [, charset, encoding, content] = /^=\?([^?\s]{1,60})\?([bq])\?([^]*)$/i.exec(text.slice(at, end)) ?? [];
    if (content === undefined) return undefined;
    const bytes = /b/i.test(encoding) ? fromBase64(content) : fromQuotedPrintable(bytesOf(content), { isWord: true });
    // Behind a "*" the language can stand (RFC 2231).
    return { charset: charset.replace(/\*.*/, "").toLowerCase(), bytes, end: end + 2 };
}
