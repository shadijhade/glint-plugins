// The text of a file, in whatever way its characters are written.

import { app, type Item } from "glint";
import { isUtf8, NO_TEXT } from "../../data/bytes.ts";
import { free } from "../../data/memory.ts";
import { say } from "../../words.ts";

/** How many bytes at the beginning tell what is in a file. */
const HEAD = 1 << 20;

/** What older programs write in a region, by its language. Everywhere else it is windows-1252. */
const OLD: Readonly<Record<string, string>> = {
    ar: "windows-1256",
    bg: "windows-1251",
    cs: "windows-1250",
    el: "windows-1253",
    he: "windows-1255",
    hu: "windows-1250",
    ja: "shift_jis",
    ko: "euc-kr",
    pl: "windows-1250",
    ru: "windows-1251",
    th: "windows-874",
    tr: "windows-1254",
    uk: "windows-1251",
    zh: "gb18030",
};

/** The first part of a file as a text, and how its characters are written. */
export async function beginningOf(item: Item): Promise<{ encoding: string; text: string }> {
    const bytes = await item.bytes(0, HEAD);
    const encoding = encodingOf(bytes);
    const text = new TextDecoder(encoding).decode(bytes, { stream: true });
    const isText = (text.match(NO_TEXT)?.length ?? 0) <= text.length / 100;
    if (!isText) throw new Error(say("This is no text, so there is no table in it"));
    return { encoding, text };
}

/** The encoding of a text from its first bytes, as `TextDecoder` calls it. */
function encodingOf(head: Uint8Array): string {
    const [first, second, third, fourth] = head;
    // Either there is a mark at the beginning, or every other byte of the first letters is 0.
    if ((first === 0xff && second === 0xfe) || (second === 0 && fourth === 0)) return "utf-16le";
    if ((first === 0xfe && second === 0xff) || (first === 0 && third === 0)) return "utf-16be";
    return isUtf8(head) ? "utf-8" : (OLD[app.region.slice(0, 2)] ?? "windows-1252");
}

/**
 * The same text on its own. One that was cut out of a longer text keeps all of that in memory, unless it is so short
 * that it has been copied anyway.
 */
export const own = (text: string): string => (text.length < 13 ? text : ` ${text}`.slice(1));

/**
 * How many characters a row can have. If much is nested in it, it takes several times as many bytes to look into it.
 */
export const LONGEST_ROW = 2 ** 24;

/** How many bytes become a text at once. Such short ones are gone from the memory soon after they were read. */
const PART = 1 << 16;

/** The text of a file, one part after another. */
export async function* textsOf(item: Item, encoding: string): AsyncGenerator<string> {
    const decoder = new TextDecoder(encoding);
    for await (const bytes of item.stream()) {
        for (let at = 0; at < bytes.length; at += PART) {
            yield decoder.decode(bytes.subarray(at, at + PART), { stream: true });
        }
        free(bytes.buffer);
    }
    yield decoder.decode();
}
