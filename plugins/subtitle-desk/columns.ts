// The column: how many subtitles there are in a file.

import { isForPerson, type Item } from "glint";
import { openSubtitles } from "./subtitles/file.ts";

/** Above this, a file isn't read for the column. A film has some 100 KB of subtitles. */
const MOST_BYTES = 2 << 20;

export async function count(item: Item): Promise<number | null> {
    if (item.size > MOST_BYTES) return null;
    try {
        return (await openSubtitles(item)).subtitles.cues.length;
    } catch (error) {
        // A broken file has no number. Its preview says why.
        if (!isForPerson(error)) throw error;
        return null;
    }
}
