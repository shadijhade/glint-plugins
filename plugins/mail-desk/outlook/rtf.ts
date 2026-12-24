// Reads RTF, by which Outlook says how a text looks. Most of it is HTML in disguise (MS-OXRTFEX), and that comes out as
// it was. Of all other RTF only the text is taken.

import { type Bytes, characters, joined, NEW_LINE, RETURN } from "../bytes/bytes.ts";
import { textInPage } from "../bytes/charsets.ts";
import type { Body } from "../mail/message.ts";

type Token =
    | { readonly kind: "open" | "close" }
    | { readonly kind: "text"; readonly bytes: Bytes }
    /** `\par`, or `\f12` with a number. */
    | { readonly kind: "word"; readonly word: string; readonly number?: number };

const [OPEN, CLOSE, BACKSLASH, APOSTROPHE] = Array.from("{}\\'", (sign) => sign.charCodeAt(0));

function* tokensIn(rtf: Bytes): Generator<Token> {
    let at = 0;
    while (at < rtf.length) {
        const byte = rtf[at];
        if (byte === BACKSLASH) {
            const { token, end } = commandAt(rtf, at + 1);
            yield token;
            at = end;
        } else if (byte === OPEN || byte === CLOSE) {
            yield { kind: byte === OPEN ? "open" : "close" };
            at += 1;
        } else if (byte === NEW_LINE || byte === RETURN || byte === 0) at += 1;
        else {
            let end = at + 1;
            while (end < rtf.length && !isSpecial(rtf[end])) end += 1;
            yield { kind: "text", bytes: rtf.subarray(at, end) };
            at = end;
        }
    }
}

const isSpecial = (byte: number): boolean =>
    byte === BACKSLASH || byte === OPEN || byte === CLOSE || byte === NEW_LINE || byte === RETURN || byte === 0;

/** What begins with the backslash before `at`, and where the text goes on. */
function commandAt(rtf: Bytes, at: number): { token: Token; end: number } {
    if (rtf[at] === APOSTROPHE) {
        const byte = parseInt(characters(rtf.subarray(at + 1, at + 3)), 16);
        return { token: { kind: "text", bytes: Uint8Array.of(byte || 63) }, end: at + 3 };
    }
    // No command is longer, and no number either.
    const [whole, word, digits] = /^([a-z]{1,32})(-?\d{1,10})? ?/i.exec(characters(rtf.subarray(at, at + 44))) ?? [];
    if (!whole) return { token: { kind: "word", word: characters(rtf.subarray(at, at + 1)) }, end: at + 1 };
    const number = digits === undefined ? undefined : Number(digits);
    // Behind this there are bytes of a picture.
    const skipped = word === "bin" ? Math.max(number ?? 0, 0) : 0;
    return { token: { kind: "word", word, number }, end: at + whole.length + skipped };
}

/** What holds up to the end of a group. */
interface State {
    readonly font?: number;
    /** How many signs stand behind a letter in Unicode for programs that don't know that. */
    readonly instead: number;
    /** Whether the group has something else than the text. */
    readonly isSkipped: boolean;
    /** Whether only a program that doesn't know of the HTML needs it. */
    readonly isForOthers: boolean;
}

interface Reading {
    state: State;
    readonly outer: State[];
    readonly fonts: Map<number, number>;
    /** The code page of all that has no font with one of its own. */
    page: number;
    isHtml: boolean;
    /** Whether the next word names a group that not all programs know. */
    isStarred: boolean;
    /** How many signs are still passed over. */
    left: number;
    /** Bytes of the text that aren't letters yet: a letter can be made of two of them. */
    held: Bytes[];
    readonly text: string[];
}

export function readRtf(rtf: Bytes): Body {
    const reading: Reading = {
        state: { instead: 1, isSkipped: false, isForOthers: false },
        outer: [],
        fonts: new Map(),
        page: 1252,
        isHtml: false,
        isStarred: false,
        left: 0,
        held: [],
        text: [],
    };
    for (const token of tokensIn(rtf)) take(token, reading);
    release(reading);
    const text = reading.text.join("");
    return reading.isHtml ? { html: text } : { plain: text };
}

/** How many groups are kept that stand in one another. */
const DEEPEST = 10_000;

function take(token: Token, reading: Reading): void {
    if (token.kind === "text") {
        const bytes = token.bytes.subarray(reading.left);
        reading.left = Math.max(0, reading.left - token.bytes.length);
        if (isShown(reading) && bytes.length > 0) reading.held.push(bytes);
        return;
    }
    if (token.kind === "word") return takeWord(token.word, token.number, reading);
    release(reading);
    reading.left = 0;
    if (token.kind === "close") reading.state = reading.outer.pop() ?? reading.state;
    else if (reading.outer.length < DEEPEST) reading.outer.push(reading.state);
}

const isShown = ({ state, isHtml }: Reading): boolean => !state.isSkipped && !(isHtml && state.isForOthers);

/** Writes the bytes that were held as the text that they are. */
function release(reading: Reading): void {
    if (reading.held.length === 0) return;
    const { state, fonts, page } = reading;
    reading.text.push(textInPage(joined(reading.held), fonts.get(state.font ?? 0) ?? page));
    reading.held = [];
}

/** Words that stand for signs. */
const SIGNS = new Map(
    Object.entries({
        par: "\n",
        line: "\n",
        sect: "\n",
        page: "\n",
        row: "\n",
        tab: "\t",
        cell: "\t",
        nestcell: "\t",
        lquote: "‘",
        rquote: "’",
        ldblquote: "“",
        rdblquote: "”",
        bullet: "•",
        endash: "–",
        emdash: "—",
        "~": "\u00a0",
        _: "\u2011",
        "\\": "\\",
        "{": "{",
        "}": "}",
    }),
);

/** Groups with something else than the text. */
const OTHERS = new Set(
    `fonttbl colortbl stylesheet info pict object header headerf headerl headerr footer footerf footerl footerr
    footnote`.split(/\s+/),
);

/** Windows' code pages for the charsets of fonts. */
const PAGES = new Map([
    [0, 1252],
    [77, 10000],
    [128, 932],
    [129, 949],
    [134, 936],
    [136, 950],
    [161, 1253],
    [162, 1254],
    [163, 1258],
    [177, 1255],
    [178, 1256],
    [186, 1257],
    [204, 1251],
    [222, 874],
    [238, 1250],
]);

function takeWord(word: string, number: number | undefined, reading: Reading): void {
    release(reading);
    const { isStarred, state, fonts } = reading;
    reading.isStarred = word === "*";
    const sign = word === "u" && number !== undefined ? String.fromCharCode(number & 0xffff) : SIGNS.get(word);
    if (sign !== undefined) {
        if (isShown(reading)) reading.text.push(sign);
        if (word === "u") reading.left = state.instead;
    } else if (word === "htmltag" && reading.isHtml) reading.state = { ...state, isSkipped: false };
    else if (isStarred || OTHERS.has(word)) reading.state = { ...state, isSkipped: true };
    else if (word === "htmlrtf") reading.state = { ...state, isForOthers: number !== 0 };
    else if (word === "uc") reading.state = { ...state, instead: Math.max(number ?? 1, 0) };
    else if (word === "f") reading.state = { ...state, font: number };
    else if (word === "fcharset") fonts.set(state.font ?? 0, PAGES.get(number ?? 0) ?? reading.page);
    else if (word === "ansicpg") reading.page = number ?? reading.page;
    else if (word === "fromhtml") reading.isHtml = true;
}
