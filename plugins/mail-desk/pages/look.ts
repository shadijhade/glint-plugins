// "Look through mail…": all messages in the chosen files and folders as one list.

import type { Call, View } from "glint";
import type { Entry } from "../boxes/entries.ts";
import { say } from "../words.ts";
import { type Failures, placeOf, showWhile } from "./batch.ts";
import { gather } from "./find.ts";
import { listOf } from "./list.ts";

export async function look(call: Call): Promise<View> {
    const { items, progress } = call;
    const entries: Entry[] = [];
    const unread: Failures = [];
    const [{ stem, isFolder }, ...others] = items;
    const { view, refresh } = listOf(
        {
            title: others.length > 0 ? say("Mail") : stem,
            entries,
            unread,
            folder: placeOf(items, say("Messages")),
            isWide: true,
            isFromMany: isFolder || others.length > 0,
        },
        call,
    );
    await showWhile(call, view, refresh, (found) =>
        gather(items, entries, unread, () => {
            found();
            return progress(say("{n} messages", { n: entries.length }));
        }),
    );
    if (entries.length === 0 && unread.length === 0) throw new Error(say("There is no mail in it"));
    return view;
}
