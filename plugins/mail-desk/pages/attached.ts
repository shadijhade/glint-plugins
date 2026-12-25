// Finds what is attached to the messages in files and folders, and saves some of it.

import type { Item, Showing } from "glint";
import type { Bytes } from "../bytes/bytes.ts";
import { type Entry, nameOfEntry, openEntry } from "../boxes/entries.ts";
import { isProgram, nameOf, write } from "../mail/files.ts";
import type { Message } from "../mail/message.ts";
import { nameBy, USUAL } from "../mail/name.ts";
import { say } from "../words.ts";
import { type Failures, folderAt, resultsOf, tried } from "./batch.ts";
import { gather } from "./find.ts";

type Progress = Showing["progress"];

/** A file in one of the messages. What is in it is only read when it is saved. */
export interface Attached {
    readonly entry: Entry;
    /** Which one of the files in its message it is. */
    readonly number: number;
    readonly name: string;
    readonly size: number;
    /** Whether it is a picture of the text, as the logo below a signature. */
    readonly isInText: boolean;
    readonly isProgram: boolean;
}

/** Gives all files in the messages of the `items` to `add`, those of each message at once. */
export async function findAttached(
    items: readonly Item[],
    add: (files: readonly Attached[]) => void,
    failures: Failures,
    progress: Progress,
): Promise<void> {
    const entries: Entry[] = [];
    await gather(items, entries, failures, () => progress(say("{n} messages", { n: entries.length })));
    const wanted = entries.filter(({ files, pictures }) => files + pictures > 0);
    const read = async ([done, entry]: [number, Entry]) => {
        await progress(done, wanted.length, entry.subject);
        return tried(failures, nameOfEntry(entry), async () => {
            const { attachments } = await openEntry(entry);
            // Not more than this is kept, as each file holds all of its message.
            return attachments.map((file, number): Attached => {
                const { size, isInText } = file;
                return { entry, number, name: nameOf(file), size, isInText, isProgram: isProgram(file) };
            });
        });
    };
    for await (const files of resultsOf(wanted.entries(), read)) {
        if (files) add(files);
    }
}

/**
 * Saves the `files` in the `folder`, or those of each message in a folder of their own there. What is the same in one
 * folder is saved once. It gives those that are saved, and the others that it left out for that.
 */
export async function saveAttached(
    files: ReadonlySet<Attached>,
    folder: () => Promise<Item>,
    hasFolders: boolean,
    failures: Failures,
    progress: Progress,
): Promise<{ saved: Attached[]; twice: Attached[] }> {
    let done = 0;
    const saved: Attached[] = [];
    const twice: Attached[] = [];
    /** The sums of the files that are in the folder. */
    let there = new Set<string>();
    for (const [entry, wanted] of Map.groupBy(files, ({ entry }) => entry)) {
        const into = hasFolders ? folderAt(async () => (await folder()).inside(nameBy(USUAL, entry))) : folder;
        if (hasFolders) there = new Set();
        const message = await tried(failures, nameOfEntry(entry), () => openEntry(entry));
        for (const file of wanted) {
            const { name } = file;
            await progress(done, files.size, name);
            done += 1;
            const bytes = message && (await tried(failures, name, () => contentOf(message, file)));
            if (!bytes) continue;
            const sum = await sumOf(bytes);
            if (there.has(sum)) {
                twice.push(file);
                continue;
            }
            const placeOf = async () => (await into()).inside(name);
            if (!(await tried(failures, name, () => write(bytes, name, placeOf, entry.sent)))) continue;
            there.add(sum);
            saved.push(file);
        }
    }
    return { saved, twice };
}

/** What is in the file. If somebody changed its message since it was found, another one can have its place there. */
async function contentOf({ attachments }: Message, { number, name, size }: Attached): Promise<Bytes> {
    const file = attachments.at(number);
    if (!file || nameOf(file) !== name || file.size !== size) throw new Error(say("It is missing in the message"));
    return file.bytes();
}

const sumOf = async (bytes: Bytes): Promise<string> =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)).toBase64();
