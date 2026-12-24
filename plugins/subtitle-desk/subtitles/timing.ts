// Other times for subtitles. Each function gives new ones and leaves the old as they are, so that a page can go back.

import { say } from "../words.ts";
import type { Cue } from "./cue.ts";
import { overlapsIn } from "./problems.ts";

/** Moves the cues with these numbers by so many milliseconds, or all of them if there are none. */
export function shifted(cues: readonly Cue[], by: number, numbers: ReadonlySet<number>): Cue[] {
    const isMoved = (number: number) => numbers.size === 0 || numbers.has(number);
    return checked(
        cues.map((cue, number) => (isMoved(number) ? { ...cue, start: cue.start + by, end: cue.end + by } : cue)),
    );
}

/** One of the two cues between which all are stretched: its number from 0 on, and when it is to begin. */
export interface Point {
    number: number;
    start: number;
}

/** Moves all cues so that two of them begin when they should, and the others in proportion. */
export function stretched(cues: readonly Cue[], first: Point, last: Point): Cue[] {
    const [from, to] = [cues[first.number].start, cues[last.number].start];
    if (from >= to || first.start >= last.start) {
        throw new Error(say("The first one has to begin before the other"));
    }
    const times = (last.start - first.start) / (to - from);
    const moved = (ms: number) => Math.round(first.start + (ms - from) * times);
    return checked(cues.map((cue) => ({ ...cue, start: moved(cue.start), end: moved(cue.end) })));
}

/** Ends each cue at least `gap` milliseconds before the next, if they overlap. Those stay that begin together. */
export function withoutOverlaps(cues: readonly Cue[], gap: number): { cues: Cue[]; fixed: number; left: number } {
    const changed = [...cues];
    let [fixed, left] = [0, 0];
    for (const [number, next] of overlapsIn(cues)) {
        const cue = cues[number];
        const begins = cues[next].start;
        // Where there is no room for the gap, it is enough that they don't overlap.
        const end = begins - gap > cue.start ? begins - gap : begins;
        if (end > cue.start) {
            changed[number] = { ...cue, end };
            fixed += 1;
        } else {
            left += 1;
        }
    }
    return { cues: changed, fixed, left };
}

function checked(cues: Cue[]): Cue[] {
    const at = cues.findIndex(({ start, end }) => start < 0 || end < 0);
    if (at >= 0) throw new Error(say("Subtitle {number} would begin before the film", { number: at + 1 }));
    return cues;
}
