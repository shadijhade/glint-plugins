// What an effect makes of the colors has to be read. In the end it is read well, and on the way there at least as well
// as before: what could hardly be read gets better step by step, so that nothing jumps when a slider is moved a little.

import { colorsOf, contrast, eachOf, isDark, middle, readable } from "../color.ts";
import { type Palette, type Seen, SIGNS } from "../theme.ts";
import { HALF } from "./brought.ts";

/** The grounds that every effect writes. */
const MAIN = ["window", "sheet", "panel"];

/** What is read, on which grounds, and how well in the end. */
const READ: readonly (readonly [key: string, on: readonly string[], least: number])[] = [
    ["text", [...MAIN, "sidebar", "preview"], 7],
    ["quiet", [...MAIN, "sidebar", "preview"], 4.5],
    ["accent", MAIN, 4.5],
    ["folder", ["sheet"], 1.6],
    ...SIGNS.map((key) => [key, ["sheet"], 3] as const),
];

/** The grounds that can be dark beside light files. Names on them are as the text is, or as the sheet. */
const BESIDE = ["title", "sidebar", "preview", "head", "toolbar", "card", "selection"];

/** How much better names must be read in the other of the two to change to it, which they do at half of the way. */
const CLEARLY = 1.3;

/** `colors` as they can be read on one another, so far on the way from what is `seen` to these `goals`. */
export function legible(colors: Palette, seen: Seen, far = 1, goals = colors): Palette {
    const all = { ...colors };
    const enough = (before: number, least: number) => least - Math.max(0, least - before) * (1 - far);
    for (const key of MAIN) {
        const most = isDark(middle(colors[key])) ? "#ffffff" : "#000000";
        const least = enough(worst(most, colorsOf(seen[key])), 9);
        all[key] = eachOf(colors[key], (part) => readable(part, [most], least));
    }
    // Beside dark files, a light sidebar has a text of its own.
    const alike = (key: string) => key in colors && isDark(middle(colors[key])) === isDark(colors.sheet);
    for (const [key, on, least] of READ) {
        const [before, now] = [seen, all].map((from) => on.filter(alike).flatMap((ground) => colorsOf(from[ground])));
        const need = enough(worst(seen[key], before), least);
        all[key] = eachOf(colors[key], (part) => readable(part, now, need));
    }
    for (const key of BESIDE.filter((key) => key in colors)) {
        const read = (from: Palette, ink: string) => worst(from[ink], colorsOf(from[key]));
        const [ink, other] = read(seen, "text") >= read(seen, "sheet") ? ["text", "sheet"] : ["sheet", "text"];
        const isOther = far >= HALF && read(goals, other) > read(goals, ink) * CLEARLY;
        const need = enough(read(seen, ink), 4.5);
        all[key] = eachOf(colors[key], (part) => readable(part, [all[isOther ? other : ink]], need));
    }
    return all;
}

/** How well `fill` is read on `grounds` where that is hardest. */
const worst = (fill: string, grounds: readonly string[]): number =>
    Math.min(...colorsOf(fill).flatMap((color) => grounds.map((ground) => contrast(color, ground))));
