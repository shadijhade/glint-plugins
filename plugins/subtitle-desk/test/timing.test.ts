// What changes times, and what finds that they are wrong.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Cue } from "../subtitles/cue.ts";
import { problemsOf } from "../subtitles/problems.ts";
import { shifted, stretched, withoutOverlaps } from "../subtitles/timing.ts";

const cue = (start: number, end: number, text = "a"): Cue => ({ start, end, text });
const times = (cues: readonly Cue[]) => cues.map(({ start, end }) => [start, end]);
const none = new Set<number>();

test("all are moved, or only those that are meant", () => {
    const cues = [cue(1000, 2000), cue(3000, 4000)];
    assert.deepEqual(times(shifted(cues, 500, none)), [
        [1500, 2500],
        [3500, 4500],
    ]);
    assert.deepEqual(times(shifted(cues, -500, new Set([1]))), [
        [1000, 2000],
        [2500, 3500],
    ]);
    assert.throws(() => shifted(cues, -1001, none), /Subtitle 1 would begin before the film/);
});

test("the others are stretched in proportion, also those outside of the two points", () => {
    const cues = [cue(1000, 1500), cue(2000, 2500), cue(3000, 3500)];
    const changed = stretched(cues, { number: 0, start: 1000 }, { number: 1, start: 3000 });
    assert.deepEqual(times(changed), [
        [1000, 2000],
        [3000, 4000],
        [5000, 6000],
    ]);
    const backwards = () => stretched(cues, { number: 1, start: 1000 }, { number: 0, start: 3000 });
    assert.throws(backwards, /has to begin before the other/);
});

test("an overlap ends at the next one, whatever their order in the file is", () => {
    const cues = [cue(3000, 4000), cue(1000, 3500), cue(5000, 6000), cue(5000, 7000)];
    const { cues: changed, fixed, left } = withoutOverlaps(cues, 100);
    assert.deepEqual(times(changed), [
        [3000, 4000],
        [1000, 2900],
        [5000, 6000],
        [5000, 7000],
    ]);
    assert.deepEqual([fixed, left], [1, 1]);
    // There is no room for the gap.
    assert.deepEqual(times(withoutOverlaps([cue(0, 90), cue(50, 90)], 60).cues)[0], [0, 50]);
});

test("each problem is found, right at its limit", () => {
    const cues = [
        cue(0, 1000, "a".repeat(20)),
        cue(1000, 2000, "a".repeat(21)),
        cue(2000, 9000, "a".repeat(42)),
        cue(8000, 20_000, "a".repeat(43)),
        cue(30_000, 30_000),
    ];
    const found = problemsOf({ format: "srt", head: "", tail: "", cues });
    assert.deepEqual(found, [[], ["fast"], ["overlap"], ["long"], ["backwards"]]);
});
