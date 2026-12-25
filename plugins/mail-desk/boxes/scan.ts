// Finds the messages in a mailbox (RFC 4155), and what is attached to them, line by line. It looks at one block after
// another, as a mailbox can have many gigabytes.

import type { Item } from "glint";
import { type Bytes, bytesOf, characters, endOfLine, NEW_LINE, nextLine, RETURN, standsAt } from "../bytes/bytes.ts";
import { type Border, borderAt, borderOf } from "../mail/count.ts";
import { headIn, isField, valueOf } from "../mail/head.ts";
import { type Summary, summaryIn } from "../mail/summary.ts";

/** A message that begins in a block. */
export interface Found {
    /** Where the line "From " stands before its head. */
    readonly at: number;
    /** Where its text ends, if the head says how long it is. */
    readonly end?: number;
    readonly summary: Summary;
    /** The borders between its parts, up to the end of the block or to the next message. */
    readonly borders: Border[];
}

export interface Scanned {
    /** What stands before the first message, and belongs to one that begins further up. */
    readonly before: Border[];
    readonly messages: Found[];
}

/** How many bytes a block has. */
export const BLOCK = 2 ** 23;

/** What is read before a block, to see whether a line there is empty, and behind it, for a head that begins at its end. */
const BEFORE = 4;
const BEHIND = 2 ** 20;

/** Looks through the lines of a file that begin between `from` and `to`. */
export async function scanBlock(item: Item, from: number, to: number): Promise<Scanned> {
    const start = Math.max(0, from - BEFORE);
    const bytes = await item.bytes(start, to - start + BEHIND);
    const { before, messages } = scan(bytes, from - start, to - start);
    const inFile = messages.map((found) => ({ ...found, at: found.at + start, end: found.end && found.end + start }));
    return { before, messages: inFile };
}

/** The most borders that are kept of a message. */
export const MOST_BORDERS = 5_000;

const DASH = 45;
const FROM = bytesOf("From ");
const MARKED = bytesOf(">From ");

const BEGIN = bytesOf("begin ");

/** Whether the line at `at` is the one before a file in uuencode: "begin 0644 photo.jpg". Its first 12 bytes tell. */
const isBeforeFile = (bytes: Bytes, at: number): boolean =>
    standsAt(bytes, BEGIN, at) && /^begin [0-7]{3,4} \S/.test(characters(bytes.subarray(at, at + 12)));

function scan(bytes: Bytes, from: number, to: number): Scanned {
    const before: Border[] = [];
    const messages: Found[] = [];
    let borders = before;
    const keep = (border: Border) => {
        if (borders.length < MOST_BORDERS) borders.push(border);
    };
    let at = from === 0 || bytes[from - 1] === NEW_LINE ? from : nextLine(bytes, from);
    while (at < to) {
        if (bytes[at] === DASH && bytes[at + 1] === DASH) {
            const { border, next } = borderAt(bytes, at);
            if (border) keep(border);
            at = next;
            continue;
        }
        if (isBeforeFile(bytes, at)) keep({ mark: "", kind: "file" });
        const begin = standsAt(bytes, FROM, at) ? headBehind(bytes, at) : undefined;
        if (begin === undefined) {
            at = nextLine(bytes, at);
            continue;
        }
        const { head, body } = headIn(bytes.subarray(begin));
        const length = valueOf(head, "Content-Length");
        borders = [borderOf(head)];
        messages.push({
            at,
            end: length ? begin + body + Number(length) : undefined,
            summary: summaryIn(head),
            borders,
        });
        at = begin + body;
    }
    return { before, messages };
}

/** The most bytes that are looked at of a line that begins with "From ". */
const LONGEST = 200;

/** Where the head begins, if the line at `at` is one before a message. In a text such a line can stand as well. */
function headBehind(bytes: Bytes, at: number): number | undefined {
    let next = nextLine(bytes, at);
    // Some programs keep the line that was there when they got the message.
    while (standsAt(bytes, MARKED, next)) next = nextLine(bytes, next);
    if (!isField(bytes, next)) return undefined;
    const line = characters(bytes.subarray(at, Math.min(endOfLine(bytes, at), at + LONGEST)));
    return isBehindEmptyLine(bytes, at) || /\d:\d\d/.test(line) ? next : undefined;
}

const isBehindEmptyLine = (bytes: Bytes, at: number): boolean =>
    at === 0 || bytes[bytes[at - 2] === RETURN ? at - 3 : at - 2] === NEW_LINE;
