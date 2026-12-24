// What takes the room in a document.

import type { Draft } from "./draft.ts";
import { dictOf, isRef, isStream, listIn, nameIn, RefMap, type Dict } from "./values.ts";
import { objectsFrom } from "./walk.ts";

/** How many bytes there are for what. */
export interface Room {
    pictures: number;
    fonts: number;
    /** What is written and drawn on the pages. */
    content: number;
}

/** What the streams are for that a dictionary has by these keys. */
const HOLDS = { FontFile: "fonts", FontFile2: "fonts", FontFile3: "fonts", Contents: "content" } as const;

export async function roomIn(draft: Draft): Promise<Room> {
    const room: Room = { pictures: 0, fonts: 0, content: 0 };
    const kinds = new RefMap<keyof Room>();
    for await (const [ref, value] of objectsFrom(draft, draft.trailer)) {
        if (isStream(value)) {
            const kind = (await nameIn(value.dict, "Subtype")) === "Image" ? "pictures" : kinds.get(ref);
            if (kind) room[kind] += await value.size();
        }
        const dict = await dictOf(value);
        if (dict) await tellKinds(dict, kinds);
    }
    return room;
}

async function tellKinds(dict: Dict, kinds: RefMap<keyof Room>): Promise<void> {
    for (const [key, kind] of Object.entries(HOLDS)) {
        // What is on a page can be cut into several streams.
        const held = [dict.get(key) ?? null, ...(await listIn(dict, key))];
        for (const ref of held) if (isRef(ref)) kinds.set(ref, kind);
    }
}
