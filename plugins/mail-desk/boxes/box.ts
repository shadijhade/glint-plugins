// A message as it stands in a mailbox (RFC 4155): below a line that begins with "From ", and with a ">" before each line
// in it that does so as well.

import { type Bytes, bytesOf, joined, NEW_LINE, nextLine, RETURN, standsAt } from "../bytes/bytes.ts";

const MARK = bytesOf(">");
/** How the line begins that stands before a message. */
export const FROM = bytesOf("From ");
const MARKED = bytesOf(">From ");

/** The message without what the mailbox has around it and in it. */
export function fromBox(bytes: Bytes): Bytes {
    let begin = nextLine(bytes, 0);
    // Some programs keep the line of the mailbox that they took it from.
    while (standsAt(bytes, MARKED, begin)) begin = nextLine(bytes, begin);
    const pieces: Bytes[] = [];
    for (const at of linesWithFrom(bytes, begin)) {
        if (bytes[at] !== MARK[0]) continue;
        pieces.push(bytes.subarray(begin, at));
        begin = at + 1;
    }
    return joined([...pieces, bytes.subarray(begin, beforeLastLine(bytes))]);
}

/** The message as a mailbox has it, with the time at which it was `sent`. */
export function toBox(message: Bytes, sent = 0): Bytes {
    const lineBreak = message[nextLine(message, 0) - 2] === RETURN ? "\r\n" : "\n";
    const [weekday, day, month, year, time] = new Date(sent).toUTCString().split(/,? /);
    const date = `${weekday} ${month} ${day.replace(/^0/, " ")} ${time} ${year}`;
    const pieces: Bytes[] = [bytesOf(`From MAILER-DAEMON ${date}${lineBreak}`)];
    let begin = 0;
    for (const at of linesWithFrom(message, 0)) {
        pieces.push(message.subarray(begin, at), MARK);
        begin = at;
    }
    const end = message.at(-1) === NEW_LINE ? lineBreak : lineBreak + lineBreak;
    return joined([...pieces, message.subarray(begin), bytesOf(end)]);
}

/** Where the lines begin that say "From ", with or without a ">" before it. */
function linesWithFrom(bytes: Bytes, from: number): number[] {
    const found: number[] = [];
    for (let at = from; at < bytes.length; at = nextLine(bytes, at)) {
        let begin = at;
        while (bytes[begin] === MARK[0]) begin += 1;
        if (standsAt(bytes, FROM, begin)) found.push(at);
    }
    return found;
}

/** Where the empty line begins that is between a message and the next one, or the end where there is none. */
function beforeLastLine(bytes: Bytes): number {
    const end = bytes.length;
    const last = bytes[end - 2] === RETURN ? end - 2 : end - 1;
    return bytes[end - 1] === NEW_LINE && bytes[last - 1] === NEW_LINE ? last : end;
}
