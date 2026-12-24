// Opens a message, whatever kind of file has it.

import type { Item } from "glint";
import { type Bytes, characters, nextLine } from "../bytes/bytes.ts";
import { sourceIn, sourceOf } from "../bytes/source.ts";
import { isCompound } from "../outlook/compound.ts";
import { messageFrom } from "../outlook/message.ts";
import { openMsg } from "../outlook/msg.ts";
import { readTnef } from "../outlook/tnef.ts";
import { say } from "../words.ts";
import type { Attachment, Message } from "./message.ts";
import { readMessage, readSigned } from "./mime.ts";

export async function openMessage(item: Item): Promise<Message> {
    // Outlook's files are read in parts, as their attachments aren't needed yet.
    if (isCompound(await item.bytes(0, 8))) return messageFrom(await openMsg(sourceIn(item)));
    return messageIn(await item.bytes(), item.name);
}

/** The message that the bytes of a file with this `name` are. */
export async function messageIn(bytes: Bytes, name = ""): Promise<Message> {
    if (isCompound(bytes)) return messageFrom(await openMsg(sourceOf(bytes)));
    const inside = (await readTnef(bytes)) ?? (/\.p7m$/i.test(name) ? await readSigned(bytes, name) : undefined);
    if (inside) return inside;
    const message = await readMessage(withoutFrame(bytes));
    if (message.head.fields.length === 0) throw new Error(say("There is no message in it"));
    return message;
}

const START = 200;

/**
 * The message without what some programs write around it. Apple Mail has the length of the message in a line before it,
 * and what it knows about it behind. Others begin it as in a mailbox, with a line "From ".
 */
export function withoutFrame(bytes: Bytes): Bytes {
    // An editor can have put a sign before all that says that it is UTF-8.
    const begin = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
    const next = nextLine(bytes, begin);
    const first = characters(bytes.subarray(begin, Math.min(next, START)));
    if (/^\d{1,12}\s*$/.test(first)) return bytes.subarray(next, next + Number(first));
    return bytes.subarray(first.startsWith("From ") ? next : begin);
}

/** Opens the message that an attachment is, if it is one. */
export function messageOf(file: Attachment): (() => Promise<Message>) | undefined {
    const isMessage = /\.(eml|msg|oft|p7m)$/i.test(file.name) || file.type === "application/vnd.ms-outlook";
    return file.message ?? (isMessage ? async () => messageIn(await file.bytes(), file.name) : undefined);
}
