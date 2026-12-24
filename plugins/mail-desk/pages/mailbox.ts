// The preview of a mailbox: all messages in it, the last ones first, though there can be gigabytes of them.

import type { Look, View } from "glint";
import { addBox, type Entry } from "../boxes/entries.ts";
import { say } from "../words.ts";
import { showWhile } from "./batch.ts";
import { listOf } from "./list.ts";

export async function mailbox(look: Look): Promise<View> {
    const { item, progress } = look;
    const entries: Entry[] = [];
    const { view, refresh } = listOf(
        { title: item.stem, entries, unread: [], folder: item.beside(item.stem), isWide: false, isFromMany: false },
        look,
    );
    await showWhile(look, view, refresh, (found) =>
        addBox(item, entries, (done) => {
            found();
            return progress(done, item.size, say("{n} messages", { n: entries.length }));
        }),
    );
    if (entries.length === 0) throw new Error(say("There are no messages in it"));
    return view;
}
