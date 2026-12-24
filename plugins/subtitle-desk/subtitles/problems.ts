// What is wrong with subtitles for those who read them.

import type { Cue, Subtitles } from "./cue.ts";
import { plain } from "./markup.ts";

export type Problem = "backwards" | "overlap" | "fast" | "long";

const MOST_A_SECOND = 20;
const MOST_IN_A_LINE = 42;

/** For each cue that is still there when the next one begins: its number, and that of the next. */
export function overlapsIn(cues: readonly Cue[]): Map<number, number> {
    // A file can have them in another order than they come.
    const order = [...cues.keys()].sort((one, other) => cues[one].start - cues[other].start || one - other);
    const pairs = order.slice(0, -1).map((number, at): [number, number] => [number, order[at + 1]]);
    return new Map(pairs.filter(([number, next]) => cues[number].end > cues[next].start));
}

/** What is wrong with each of the cues, in their order. */
export function problemsOf({ cues, format }: Subtitles): Problem[][] {
    const overlaps = overlapsIn(cues);
    return cues.map(({ start, end, text }, number) => {
        const lengths = plain(text, format)
            .split("\n")
            .map((line) => [...line].length);
        const letters = lengths.reduce((sum, length) => sum + length, 0);
        const found: Problem[] = [];
        if (end <= start) found.push("backwards");
        else if (letters / ((end - start) / 1000) > MOST_A_SECOND) found.push("fast");
        if (overlaps.has(number)) found.push("overlap");
        if (lengths.some((length) => length > MOST_IN_A_LINE)) found.push("long");
        return found;
    });
}
