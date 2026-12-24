// Writes a message as MIME (RFC 5322, 2045 to 2047 and 2231), so that each mail program can open it.

import { type Bytes, bytesOf, characters, joined, standsAt } from "../bytes/bytes.ts";
import { base64Lines } from "../bytes/encodings.ts";
import type { Sent } from "./dates.ts";
import { bytesIn } from "./files.ts";
import type { Attachment, Body, Message } from "./message.ts";
import type { Person } from "./people.ts";

/** A part of the message in pieces: its head, an empty line, and what is in it. */
type Part = readonly Bytes[];

/** The message as the bytes of an .eml file. `missed` hears of each file that can't be read, and so isn't in it. */
export async function writeMessage(message: Message, missed?: (file: Attachment) => void): Promise<Bytes> {
    const head = fieldsOf(message).map(([name, value]) => folded(name, value));
    const start = bytesOf(`${head.join("")}MIME-Version: 1.0\r\n`);
    // Only as it came is it still signed, and only so can somebody read it who has the key.
    if (message.sealed) return joined([start, message.sealed]);
    const text: Part[] = [together("mixed", textsOf(message).map(bodyPart))];
    const files: Part[] = [];
    for (const file of message.attachments) {
        const bytes = await bytesIn(file);
        if (bytes) (file.isInText ? text : files).push(filePart(file, bytes));
        else missed?.(file);
    }
    return joined([start, ...together("mixed", [together("related", text), ...files])]);
}

/** The fields of the head that it came with, but for those about its parts, and behind them what isn't in it. */
function fieldsOf(message: Message): (readonly [string, string])[] {
    const { head, from, sender, replyTo, to, cc, bcc, subject, sent } = message;
    const kept = head.fields.filter(({ name }) => /^[!-9;-~]+$/.test(name) && !/^(content-|mime-version$)/i.test(name));
    const names = new Set(kept.map(({ name }) => name.toLowerCase()));
    const own = [
        ["From", peopleAs(from)],
        ["Sender", peopleAs(sender ? [sender] : [])],
        ["Reply-To", peopleAs(replyTo)],
        ["To", peopleAs(to)],
        ["Cc", peopleAs(cc)],
        ["Bcc", peopleAs(bcc)],
        ["Subject", encoded(subject)],
        ["Date", sent ? dateAs(sent) : ""],
    ] as const;
    const missing = own.filter(([name, value]) => value && !names.has(name.toLowerCase()));
    return [...kept.map(({ name, value }) => [name, value] as const), ...missing];
}

/** How long a line gets where it can be broken. */
const LONGEST = 76;

function folded(name: string, value: string): string {
    const [first, ...words] = value.split(/[ \t\r\n\0]+/);
    const lines = [`${name}: ${first}`];
    for (const word of words) {
        const line = lines[lines.length - 1];
        if (line.length + word.length < LONGEST) lines[lines.length - 1] = `${line} ${word}`;
        else lines.push(` ${word}`);
    }
    return `${lines.join("\r\n")}\r\n`;
}

const peopleAs = (people: readonly Person[]): string => people.map(personAs).join(", ");

function personAs({ name, address }: Person): string {
    // Within a company, Outlook knows people without an address. Their name stands for them.
    if (!address) return phrase(name);
    const plain = address.replace(/[<>\s]/g, "");
    return name ? `${phrase(name)} <${plain}>` : plain;
}

/** A name, in quotes where it needs them. */
function phrase(name: string): string {
    if (isAscii(name) && !name.includes("=?")) return `"${name.replace(/["\\]/g, "\\$&")}"`;
    return encoded(name);
}

const isAscii = (text: string): boolean => /^[ -~]*$/.test(text);

/** The most bytes in one encoded word, so that it fits into a line with the name of a field before it. */
const IN_WORD = 39;

/** A text as it can stand in a head. If it isn't plain, it is cut into words, each with whole characters. */
function encoded(text: string): string {
    if (isAscii(text) && !text.includes("=?")) return text;
    const words = [""];
    for (const character of text.toWellFormed()) {
        const word = words[words.length - 1] + character;
        if (bytesOf(word).length > IN_WORD) words.push(character);
        else words[words.length - 1] = word;
    }
    return words.map((word) => `=?utf-8?B?${bytesOf(word).toBase64()}?=`).join(" ");
}

/** "Thu, 24 Dec 2026 10:11:12 +0100", by the clock of the sender. */
function dateAs({ time, offset = 0 }: Sent): string {
    const two = (number: number) => String(Math.trunc(number)).padStart(2, "0");
    const minutes = Math.abs(offset);
    const zone = `${offset < 0 ? "-" : "+"}${two(minutes / 60)}${two(minutes % 60)}`;
    return new Date(time + offset * 60_000).toUTCString().replace("GMT", zone);
}

/** The texts, with what an appointment says before that of its own. */
export function textsOf({ facts = [], bodies }: Message): readonly Body[] {
    const texts = bodies.length > 0 ? bodies : [{ plain: "" }];
    return facts.length > 0 ? [{ plain: facts.map((fact) => fact.join(": ")).join("\n") }, ...texts] : texts;
}

/** Puts parts into one that has them all, unless there is only one. */
function together(kind: string, parts: readonly Part[]): Part {
    if (parts.length === 1) return parts[0];
    const border = borderFor(parts.flat());
    return [
        bytesOf(`Content-Type: multipart/${kind}; boundary="${border}"\r\n\r\n`),
        ...parts.flatMap((part) => [bytesOf(`--${border}\r\n`), ...part, bytesOf("\r\n")]),
        bytesOf(`--${border}--\r\n`),
    ];
}

const BORDER = "=_part_";

/** A border that stands nowhere in the `pieces`, as in a message in them: the number of it is higher than of all there. */
function borderFor(pieces: readonly Bytes[]): string {
    const start = bytesOf(BORDER);
    let last = 0;
    for (const piece of pieces) {
        for (let at = piece.indexOf(start[0]); at >= 0; at = piece.indexOf(start[0], at + 1)) {
            if (!standsAt(piece, start, at)) continue;
            const digits = characters(piece.subarray(at + start.length, at + start.length + 9));
            last = Math.max(last, parseInt(digits, 10) || 0);
        }
    }
    return `${BORDER}${last + 1}`;
}

/** The text without its look first, as the last way that a program knows is the one it shows. */
function bodyPart({ plain, html }: Body): Part {
    const parts: Part[] = [];
    if (plain !== undefined || html === undefined) parts.push(textPart(plain ?? "", "plain"));
    if (html !== undefined) parts.push(textPart(html, "html"));
    return together("alternative", parts);
}

function textPart(text: string, type: string): Part {
    const lines = text.toWellFormed().split(/\r\n?|\n/);
    const bytes = bytesOf(lines.join("\r\n"));
    // A line of a mail can have 998 bytes, and a letter up to three.
    const isPlain = !text.includes("\0") && lines.every(({ length }) => length * 3 < 998);
    const head = [
        `Content-Type: text/${type}; charset=utf-8`,
        `Content-Transfer-Encoding: ${isPlain ? "8bit" : "base64"}`,
    ];
    return [headOf(head), ...(isPlain ? [bytes] : base64Lines(bytes))];
}

function filePart(file: Attachment, bytes: Bytes): Part {
    const { name, isInText, sources } = file;
    // A message in another one has to stand there as it is.
    const isMessage = file.message !== undefined && file.type.startsWith("message/");
    const type = /^(?!multipart|message)[a-z]+\/[\w.+-]+$/.test(file.type) ? file.type : "application/octet-stream";
    const id = sources.find((source) => source.startsWith("cid:"))?.slice(4);
    const head = [
        `Content-Type: ${isMessage ? "message/rfc822" : type}${parameter("name", name)}`,
        `Content-Disposition: ${isInText ? "inline" : "attachment"}${parameter("filename", name)}`,
        ...(id ? [`Content-ID: <${id.replace(/[^!-~]|[<>]/g, "")}>`] : []),
        `Content-Transfer-Encoding: ${isMessage ? "8bit" : "base64"}`,
    ];
    return [headOf(head), ...(isMessage ? [bytes] : base64Lines(bytes))];
}

const headOf = (fields: readonly string[]): Bytes => bytesOf(`${fields.join("\r\n")}\r\n\r\n`);

/** How many signs of an encoded value stand in one line. */
const IN_LINE = 60;

/** A name in a head. One that isn't plain is encoded and cut into pieces, which are numbered. */
function parameter(key: string, value: string): string {
    if (!value) return "";
    if (isAscii(value) && value.length <= IN_LINE) return `;\r\n ${key}="${value.replace(/["\\]/g, "\\$&")}"`;
    const signs = Array.from(value.toWellFormed(), (sign) => encodeURIComponent(sign).replace(/['()*!~]/g, percent));
    const pieces = [""];
    for (const sign of signs) {
        if (pieces[pieces.length - 1].length + sign.length > IN_LINE) pieces.push("");
        pieces[pieces.length - 1] += sign;
    }
    return pieces.map((piece, at) => `;\r\n ${key}*${at}*=${at === 0 ? "utf-8''" : ""}${piece}`).join("");
}

const percent = (sign: string): string => `%${sign.charCodeAt(0).toString(16).toUpperCase()}`;
