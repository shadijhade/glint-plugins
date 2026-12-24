// Small drawings of what is hard to see in a look: words and signs in their own colors, as they stand in the window.

import { type Pair } from "./check.ts";
import { colorsOf, contrast, middle, readable } from "./color.ts";
import {
    box,
    clipped,
    cornered,
    disc,
    filled,
    lined,
    type Look,
    lookOf,
    painted,
    path,
    roundOf,
} from "./poster/look.ts";
import { say as written, wideOf } from "./poster/words.ts";
import { type Seen, SIGNS, type Theme } from "./theme.ts";

const WIDE = 320;
/** How high a row is, how far what is on it is from the edges, and how large its words are. */
const [ROW, EDGE, SIZE] = [36, 14, 14];

/** What the words on a sample are, and how they are written. */
interface Words {
    text: string;
    font?: string;
    isFromRight: boolean;
}

/** What is `drawn` on so many rows, with corners as round as those of the window's own parts. */
function drawing(high: number, look: Look, drawn: string): string {
    const round = roundOf(look, "Controls", 8, 16);
    const room = clipped(look, "room", cornered({ x: 0, y: 0, wide: WIDE, high }, [round, round, round, round]), drawn);
    return (
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDE} ${high}" width="${WIDE * 2}" height="${high * 2}">` +
        `<defs>${[...look.defs.values()].join("")}</defs>${room}</svg>`
    );
}

/** `text` in the middle of the row that begins at `y`, `past` so much from the edge where one begins to read. */
function line({ text, font = "Segoe UI", isFromRight }: Words, y: number, color: string, past = 0): string {
    const size = Math.min(SIZE, (WIDE - EDGE * 2 - past) / wideOf(text, font));
    const x = isFromRight ? WIDE - EDGE - past : EDGE + past;
    return written(text, x, y + ROW / 2 + 5, { size, color, font, at: isFromRight ? "right" : "left" });
}

/** A tick in this `color` at the end of the row that begins at `y`. */
function tick(y: number, color: string, isFromRight: boolean): string {
    const x = isFromRight ? EDGE : WIDE - EDGE - 12;
    return path(`M${x} ${y + 18}l4.5 4.5L${x + 12} ${y + 13}`, `${lined(color, 2)} stroke-linecap="round"`);
}

/** The colors that `pair` is about, where it isn't about words. */
function shownIn({ id, least }: Pair, seen: Seen): string[] {
    if (id === "folder") return [seen.folder];
    if (id === "accent") return [middle(seen.accent)];
    if (id !== "signs") return [];
    return SIGNS.map((key) => seen[key]).filter((color) => contrast(color, seen.sheet) < least);
}

/**
 * What can't be read well in `theme`, in the colors that there are `now`, and below that in those that it has `then`.
 * The words are the same both times.
 */
export function sampleOf(
    pair: Pair,
    theme: Theme,
    [now, then]: readonly [now: Seen, then: Seen],
    words: Words,
): string {
    const look = lookOf(theme, now);
    // Those that are too faint now are the ones to look at in both rows.
    const faint = SIGNS.filter((key) => contrast(now[key], now.sheet) < pair.least).slice(0, 6);
    const rows = [now, then].map((seen, at) => {
        const y = at * ROW;
        const shown = pair.id === "signs" ? faint.map((key) => seen[key]) : shownIn(pair, seen);
        const dots = shown.map((color, nth) => {
            const x = EDGE + 6 + nth * 18;
            return disc(words.isFromRight ? WIDE - x : x, y + ROW / 2, 6, filled(color));
        });
        const ink = shown.length > 0 ? readable(seen.text, colorsOf(seen[pair.on])) : seen[pair.text];
        return (
            box(0, y, WIDE, ROW, 0, painted(look, seen[pair.on])) +
            dots.join("") +
            line(words, y, ink, shown.length > 0 ? shown.length * 18 + 4 : 0) +
            (at > 0 ? tick(y, ink, words.isFromRight) : "")
        );
    });
    return drawing(ROW * 2, look, rows.join(""));
}

/** Colors that look alike, each pair in a row on the files' ground with `words` that say what they are of. */
export function alikeOf(pairs: readonly (readonly [string, string, Words])[], theme: Theme, seen: Seen): string {
    const look = lookOf(theme, seen);
    const ink = readable(seen.text, [seen.sheet]);
    const rows = pairs.map(([one, other, words], at) => {
        const y = at * ROW;
        const dot = (color: string, x: number) => disc(words.isFromRight ? WIDE - x : x, y + ROW / 2, 8, filled(color));
        return dot(one, EDGE + 8) + dot(other, EDGE + 20) + line(words, y, ink, 40);
    });
    const high = ROW * pairs.length;
    return drawing(high, look, box(0, 0, WIDE, high, 0, filled(seen.sheet)) + rows.join(""));
}
