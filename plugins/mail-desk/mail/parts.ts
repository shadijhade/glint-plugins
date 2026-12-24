// The parts of a message (RFC 2045 and 2046): a text and its files, one in another as boxes are.

import { type Bytes, bytesOf, characters, endOfLine, NEW_LINE, nextLine, RETURN, standsAt } from "../bytes/bytes.ts";
import { fromBase64, fromQuotedPrintable, takeUuencoded } from "../bytes/encodings.ts";
import { described, type Head, headIn, valueOf } from "./head.ts";

export interface Part {
    readonly head: Head;
    /** What it is, in small letters: "text/plain". */
    readonly type: string;
    /** What is said about that, as the charset of a text. */
    readonly about: ReadonlyMap<string, string>;
    /** "attachment" or "inline", if it says that. */
    readonly disposition: string;
    /** What the file is called that it is, if it is one. */
    readonly fileName: string;
    /** What stands below the head, as it came. */
    readonly body: Bytes;
    readonly parts: readonly Part[];
}

/** How deep parts can be in one another, and how many there can be. Nobody writes more, but somebody may try. */
const DEEPEST = 20;
const MOST_PARTS = 2_000;

/** The part that the `bytes` are. A whole message is one, too. */
export function partIn(bytes: Bytes): Part {
    let left = MOST_PARTS;

    function read(bytes: Bytes, otherwise: string, depth: number): Part {
        left -= 1;
        const { head, body: at } = headIn(bytes);
        const part = { ...aboutPart(head, otherwise), head, body: bytes.subarray(at), parts: [] };
        const { type, about, body } = part;
        if (!type.startsWith("multipart/") || depth === DEEPEST) return part;
        const pieces = piecesOf(body, about.get("boundary") ?? firstBoundary(body), left);
        // Without its boundary in it, nobody can say what it is but a text.
        if (pieces.length === 0) return { ...part, type: "text/plain" };
        const kind = type === "multipart/digest" ? "message/rfc822" : "text/plain";
        const parts: Part[] = [];
        for (const piece of pieces) if (left > 0) parts.push(read(piece, kind, depth + 1));
        return { ...part, parts };
    }

    return read(bytes, "text/plain", 0);
}

/** What the `head` says of its part. A type that is none is `otherwise`. */
export function aboutPart(
    head: Head,
    otherwise = "text/plain",
): Pick<Part, "type" | "about" | "disposition" | "fileName"> {
    const { value, about } = described(valueOf(head, "Content-Type"));
    const disposition = described(valueOf(head, "Content-Disposition"));
    const type = /^[a-z]+\/[^\s()/]+/.exec(value)?.[0] ?? otherwise;
    return {
        type,
        about,
        disposition: disposition.value,
        fileName: disposition.about.get("filename") ?? "",
    };
}

const DASH = 45;

/** What stands between the lines that begin with the `boundary`. The last one can be missing. */
function piecesOf(body: Bytes, boundary: string, most: number): Bytes[] {
    const mark = bytesOf(`--${boundary}`);
    const pieces: Bytes[] = [];
    let begin = -1;
    let at = boundary ? findLine(body, mark, 0) : -1;
    while (at >= 0 && pieces.length < most) {
        if (begin >= 0) pieces.push(body.subarray(begin, Math.max(begin, beforeBreak(body, at))));
        const behind = at + mark.length;
        if (body[behind] === DASH && body[behind + 1] === DASH) return pieces;
        begin = nextLine(body, behind);
        at = findLine(body, mark, begin);
    }
    if (begin >= 0 && begin < body.length) pieces.push(body.subarray(begin));
    return pieces;
}

/** The next line that begins with the `mark` and goes on as that of a boundary can, or -1. */
function findLine(bytes: Bytes, mark: Bytes, from: number): number {
    for (let at = bytes.indexOf(DASH, from); at >= 0; at = bytes.indexOf(DASH, at + 1)) {
        const isLine = at === 0 || bytes[at - 1] === NEW_LINE;
        if (!isLine || !standsAt(bytes, mark, at)) continue;
        const next = bytes[at + mark.length] ?? NEW_LINE;
        if (next <= 32 || next === DASH) return at;
    }
    return -1;
}

/** The line break before a boundary belongs to that. */
function beforeBreak(bytes: Bytes, at: number): number {
    const end = at > 0 && bytes[at - 1] === NEW_LINE ? at - 1 : at;
    return end > 0 && end < at && bytes[end - 1] === RETURN ? end - 1 : end;
}

/** The boundary in the first line that looks like one, where the head doesn't say it. */
function firstBoundary(body: Bytes): string {
    for (let at = 0; at < body.length; at = nextLine(body, at)) {
        if (body[at] !== DASH || body[at + 1] !== DASH) continue;
        return characters(body.subarray(at + 2, Math.min(endOfLine(body, at), at + 72))).trimEnd();
    }
    return "";
}

const encodingOf = (head: Head): string => described(valueOf(head, "Content-Transfer-Encoding")).value;

/** What is in the part, whatever way it is written down in. */
export function contentOf({ head, body }: Part): Bytes {
    const encoding = encodingOf(head);
    if (encoding === "base64") return fromBase64(body);
    if (encoding === "quoted-printable") return fromQuotedPrintable(body);
    if (/^(x-)?uu(encode)?$/.test(encoding)) return takeUuencoded(characters(body)).files[0]?.bytes ?? body;
    return body;
}

/** How many bytes {@link contentOf} gives. It is right for Base64 whose lines are all as long as the first one. */
export function sizeOf({ head, body }: Part): number {
    if (encodingOf(head) !== "base64") return body.length;
    let end = body.length;
    while (end > 0 && body[end - 1] <= 32) end -= 1;
    if (end === 0) return 0;
    const line = nextLine(body, 0);
    const breaks = (Math.ceil(end / line) - 1) * (line - endOfLine(body, 0));
    const padding = [1, 2].filter((back) => body[end - back] === 61).length;
    return Math.max(0, Math.floor(((end - breaks) * 3) / 4) - padding);
}
