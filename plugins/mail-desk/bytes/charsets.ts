// Turns bytes into texts by the names that mail has for their charsets, and by the numbers that Windows has for them.

import { type Bytes, characters } from "./bytes.ts";
import { fromBase64 } from "./encodings.ts";

/** What programs write and a `TextDecoder` doesn't know: other names, and "cp" with the number of a code page. */
const OTHER_NAMES = new Map(
    Object.entries({
        ansi: "windows-1252",
        "latin-1": "windows-1252",
        cp874: "windows-874",
        cp932: "shift_jis",
        cp936: "gbk",
        cp949: "euc-kr",
        cp950: "big5",
        cp1200: "utf-16le",
        cp1201: "utf-16be",
        cp10000: "macintosh",
        cp20866: "koi8-r",
        cp21866: "koi8-u",
        cp50220: "iso-2022-jp",
        cp50221: "iso-2022-jp",
        cp50222: "iso-2022-jp",
        cp51932: "euc-jp",
        cp51936: "gbk",
        cp51949: "euc-kr",
        cp54936: "gb18030",
        cp65000: "utf-7",
        cp65001: "utf-8",
        "unicode-1-1-utf-7": "utf-7",
    }),
);

/** The upper half of the code pages that DOS had. */
const DOS = new Map(
    Object.entries({
        cp437:
            "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀" +
            "αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0",
        cp850:
            "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀" +
            "ÓßÔÒõÕµþÞÚÛÙýÝ¯´\u00ad±‗¾¶§÷¸°¨·¹³²■\u00a0",
    }),
);

/** ISO 8859-1 has this number in Windows, and the others follow it. */
const FIRST_ISO_PAGE = 28_591;

/** The names that say no more than that nobody thought about it. */
const NO_NAMES = ["", "ascii", "us-ascii", "cp20127", "unknown-8bit", "x-unknown", "default"];

const STRICT = new TextDecoder("utf-8", { fatal: true });
const WESTERN = new TextDecoder("windows-1252");
const UTF16 = new TextDecoder("utf-16be");

/**
 * The text that the bytes are in this `charset`. Where none is named, or one that nobody knows, it is UTF-8 if it can be,
 * and else what the west of Europe wrote before that.
 */
export function textIn(bytes: Bytes, charset = ""): string {
    const given = charset
        .trim()
        .toLowerCase()
        .replace(/^(cp-|ibm-?)/, "cp");
    const name = OTHER_NAMES.get(given) ?? given;
    if (name === "utf-7") return fromUtf7(bytes);
    const upper = DOS.get(name);
    if (upper) return characters(bytes).replace(/[\x80-\xff]/g, (sign) => upper[sign.charCodeAt(0) - 128]);
    const decoder = NO_NAMES.includes(name) ? undefined : decoderFor(name);
    return decoder?.decode(bytes) ?? utf8In(bytes) ?? WESTERN.decode(bytes);
}

/** The text in one of Windows' code pages, by its number. */
export function textInPage(bytes: Bytes, page: number): string {
    const iso = page - FIRST_ISO_PAGE + 1;
    return textIn(bytes, iso > 0 && iso <= 16 ? `iso-8859-${iso}` : `cp${page}`);
}

/** How far into a page its charset is looked for. */
const START_OF_PAGE = 2048;

/** The text of a page of HTML, which can name its charset itself. */
export function webPageIn(bytes: Bytes, charset = ""): string {
    const start = characters(bytes.subarray(0, START_OF_PAGE));
    return textIn(bytes, charset || /<meta[^>]{1,200}charset=["']?([\w-]{1,40})/i.exec(start)?.[1]);
}

/** The text in UTF-8, or nothing if the bytes are something else. */
export function utf8In(bytes: Bytes): string | undefined {
    try {
        return STRICT.decode(bytes);
    } catch {
        return undefined;
    }
}

function decoderFor(name: string): TextDecoder | undefined {
    try {
        return new TextDecoder(name);
    } catch {
        // A stranger's mail can name anything.
        return undefined;
    }
}

/**
 * RFC 2152: what isn't ASCII stands between "+" and "-" as UTF-16 in Base64, and "+-" is a plus. With fewer than three
 * signs behind it, a "+" can only be itself.
 */
const fromUtf7 = (bytes: Bytes): string =>
    characters(bytes).replace(/\+(?:-|([A-Za-z0-9+/]{3,})-?)/g, (_, packed?: string) =>
        packed ? UTF16.decode(fromBase64(packed)) : "+",
    );
