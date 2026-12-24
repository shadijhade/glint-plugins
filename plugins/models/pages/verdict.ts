// What a check for printing says of a model in words.

import { ui, type Content, type Value } from "glint";
import { isMendable, isSound, type Counts } from "../check/faults.ts";
import { say } from "../words.ts";

/** Whether nothing at all is wrong. */
const isFine = (counts: Counts): boolean => isSound(counts) && !isMendable(counts);

/** What the person should know first. */
export function verdictOf(counts: Counts): Content {
    if (isFine(counts)) return ui.note(say("A printer can make it as it is"), "good");
    if (isSound(counts)) {
        return ui.note(say("A printer can make it. Repair takes out the triangles that aren't needed"), "good");
    }
    if (isMendable(counts)) {
        return ui.note(say("A printer will have trouble with it. Repair writes a mended copy next to it"), "warn");
    }
    return ui.note(
        say("Some surfaces meet at one edge, so a slicer has to guess what is inside. Most get it right"),
        "warn",
    );
}

/** The same in a word or two. */
export function resultOf(counts: Counts): Value {
    if (isFine(counts)) return { chip: say("Ready"), tone: "good" };
    if (isSound(counts)) return { chip: say("Nearly ready"), tone: "good" };
    return isMendable(counts)
        ? { chip: say("Needs repair"), tone: "warn" }
        : { chip: say("Shared edges"), tone: "warn" };
}

/** The faults by their names. */
const NAMES: readonly (readonly [kind: keyof Counts, name: () => string])[] = [
    ["holes", () => say("Holes")],
    ["turned", () => say("Triangles facing inwards")],
    ["crowded", () => say("Shared edges")],
    ["doubles", () => say("Triangles there twice")],
    ["empty", () => say("Triangles without an area")],
];

/** How many of each there are, without those that there are none of. */
export function faultsFacts(counts: Counts): [string, Value][] {
    return NAMES.map(([kind, name]) => [name(), counts[kind] || null]);
}

/** What a repair has done: the faults `before` and `after` it. */
export function comparedFaults(before: Counts, after: Counts): Content {
    const rows = NAMES.filter(([kind]) => before[kind] + after[kind] > 0);
    return ui.table(
        [
            { title: say("Fault"), value: ([, name]) => name() },
            { title: say("Before"), value: ([kind]) => before[kind] },
            { title: say("After"), value: ([kind]) => after[kind] },
        ],
        rows,
    );
}
