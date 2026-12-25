// Turns messages into other kinds of files: single ones, a mailbox, pages for the browser, or plain texts.

import type { Item } from "glint";
import { toBox } from "../boxes/box.ts";
import { bytesOfEntry, type Entry, MOST_ENTRIES, nameOfEntry, openEntry } from "../boxes/entries.ts";
import type { Bytes } from "../bytes/bytes.ts";
import { asPage, asText } from "../mail/export.ts";
import { nameOf } from "../mail/files.ts";
import { nameBy, USUAL } from "../mail/name.ts";
import { withoutFrame } from "../mail/open.ts";
import { writeMessage } from "../mail/write.ts";
import { isCompound } from "../outlook/compound.ts";
import { say } from "../words.ts";
import { type Failures, tried } from "./batch.ts";
import type { Conversion, Made } from "./convert.ts";
import { gather } from "./find.ts";

/** Writes each message as a file of this type: beside its old file, or for those of a mailbox into a folder. */
export const toFiles =
    (type: "eml" | "html" | "txt"): Conversion =>
    async (items, { progress }, failures) => {
        const entries = await entriesIn(items, progress, failures);
        const wanted = entries.filter(({ item, at }) => at !== undefined || item.type !== type);
        const folders = new Map<string, Item>();
        const placeOf = async (entry: Entry) => {
            const { item, at } = entry;
            if (at === undefined) return item.beside(`${item.stem}.${type}`);
            const folder = folders.get(item.path) ?? (await item.beside(item.stem).makeFolder());
            folders.set(item.path, folder);
            return folder.inside(nameBy(USUAL, entry, `.${type}`));
        };
        let made: Made = { count: 0 };
        for (const [done, entry] of wanted.entries()) {
            await progress(done, wanted.length, entry.subject);
            const data = await tried(failures, nameOfEntry(entry), () => contentOf(entry, type, failures));
            if (data === undefined) continue;
            const place = await placeOf(entry);
            const file = await tried(failures, nameOfEntry(entry), () => place.write(data, { modified: entry.sent }));
            if (file) made = { count: made.count + 1, last: folders.get(entry.item.path) ?? file };
        }
        return made;
    };

/** Writes all messages into one mailbox. */
export const toMailbox: Conversion = async (items, { progress }, failures) => {
    const entries = await entriesIn(items, progress, failures);
    // Programs write new messages at the end.
    entries.sort((one, other) => (one.sent ?? 0) - (other.sent ?? 0));
    async function* messages() {
        let isEmpty = true;
        for (const [done, entry] of entries.entries()) {
            await progress(done, entries.length, entry.subject);
            const bytes = await tried(failures, nameOfEntry(entry), () => mimeOf(entry, failures));
            if (!bytes) continue;
            yield toBox(bytes, entry.sent);
            isEmpty = false;
        }
        if (isEmpty) throw new Error(say("None of the messages can be read"));
    }
    const [first, ...others] = items;
    const name = others.length > 0 ? say("Messages") : first.stem;
    return { count: 1, last: await first.beside(`${name}.mbox`).write(messages()) };
};

/** All messages in the `items`. A mailbox without any is one of the `failures`. */
async function entriesIn(items: readonly Item[], progress: (text: string) => Promise<void>, failures: Failures) {
    const entries: Entry[] = [];
    await gather(items, entries, failures, () => progress(say("{n} messages", { n: entries.length })));
    const known = new Set<Item | string>([...failures.map(([what]) => what), ...entries.map(({ item }) => item)]);
    // With the most messages that are kept, there can be mailboxes that nobody looked into.
    const empty = entries.length < MOST_ENTRIES ? items.filter((item) => !known.has(item)) : [];
    for (const item of empty) failures.push([item, say("There are no messages in it")]);
    return entries;
}

async function contentOf(entry: Entry, type: "eml" | "html" | "txt", failures: Failures): Promise<Bytes | string> {
    if (type === "eml") return mimeOf(entry, failures);
    const message = await openEntry(entry);
    return type === "html" ? asPage(message) : asText(message);
}

/** The message as it goes through the internet. What comes from Outlook is written anew, and all others are as they were. */
async function mimeOf(entry: Entry, failures: Failures): Promise<Bytes> {
    if (!isCompound(await entry.item.bytes(0, 8))) return withoutFrame(await bytesOfEntry(entry));
    return writeMessage(await openEntry(entry), (file) => {
        const problem = say("The new file is without “{name}”, which can't be read", { name: nameOf(file) });
        failures.push([nameOfEntry(entry), problem]);
    });
}
