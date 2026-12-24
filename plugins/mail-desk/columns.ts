// The columns in the list of files. A message is read once for all of them.

import type { Item } from "glint";
import { type Glimpse, glimpseOf } from "./mail/glimpse.ts";

/** What was read. Glint has the same `Item` for all columns, and lets it go once nobody looks at it any more. */
const read = new WeakMap<Item, Promise<Glimpse | undefined>>();

/** Makes a column of what `from` has of a message. One that is only online isn't downloaded for that. */
const column =
    <Of>(from: (glimpse: Glimpse) => Of) =>
    async (item: Item): Promise<Awaited<Of> | undefined> => {
        if (item.isOnline) return undefined;
        const reading = read.get(item) ?? glimpseOf(item);
        read.set(item, reading);
        const glimpse = await reading;
        return glimpse && (await from(glimpse));
    };

export const columns = {
    subject: column(({ summary }) => summary.subject),
    from: column(({ summary }) => summary.from),
    to: column(({ summary }) => summary.to),
    sent: column(({ summary }) => summary.sent),
    attachments: column(async ({ count }) => (await count()).files),
};
