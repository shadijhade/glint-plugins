// Takes messages out of a list, as files of their own.

import { type Item, type Place, type Showing, temporaryFolder } from "glint";
import { bytesOfEntry, type Entry, nameOfEntry } from "../boxes/entries.ts";
import type { Bytes } from "../bytes/bytes.ts";
import { nameBy, USUAL } from "../mail/name.ts";
import { say } from "../words.ts";
import { type Failures, folderAt, tried } from "./batch.ts";

/** Saves the messages in a new folder at this place. */
export async function saveEntries(
    entries: ReadonlySet<Entry>,
    place: Place,
    failures: Failures,
    { progress, notify }: Showing,
): Promise<void> {
    const folder = folderAt(() => place);
    let n = 0;
    for (const [done, entry] of Array.from(entries).entries()) {
        await progress(done, entries.size, entry.subject);
        const bytes = await tried(failures, nameOfEntry(entry), () => bytesOfEntry(entry));
        if (!bytes) continue;
        const into = await folder();
        if (await tried(failures, nameOfEntry(entry), () => write(bytes, entry, into))) n += 1;
    }
    if (n > 0) notify(say("{n} messages are saved in “{folder}”", { n, folder: await folder() }));
}

/** Opens the messages in the program that Windows has for them. */
export async function openEntries(entries: ReadonlySet<Entry>, { open }: Showing): Promise<void> {
    for (const entry of entries) {
        const isFile = entry.at === undefined;
        await open(isFile ? entry.item : await write(await bytesOfEntry(entry), entry, await temporaryFolder()));
    }
}

function write(bytes: Bytes, entry: Entry, folder: Item): Promise<Item> {
    const { item, at, sent } = entry;
    const name = nameBy(USUAL, entry, at === undefined ? `.${item.type}` : ".eml");
    return folder.inside(name).write(bytes, { modified: sent });
}
