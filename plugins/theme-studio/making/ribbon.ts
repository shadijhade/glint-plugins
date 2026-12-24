// All looks that there were as one ribbon, from the first to the newest: a bar for each, in its own colors.

import { middle } from "./color.ts";
import type { Moment } from "./history.ts";
import { box, disc, filled, lined, n } from "./poster/look.ts";
import { paletteOf, type Seen } from "./theme.ts";

/** How large the ribbon is, how far a bar is from its edges, and how much of a bar has the color of the accent. */
const [WIDE, HIGH, EDGE, FOOT] = [320, 34, 5, 6];

/** What the bars have where a theme names no color: Glint's own, in the light and in the dark. */
const USUAL = [
    { window: "#f4f4f5", accent: "#db2979" },
    { window: "#1a1a1e", accent: "#ec4699" },
];

/** `moments` beside each other. The one that is seen, whose `id` is `here`, is higher than the others. */
export function ribbonOf(moments: readonly Moment[], here: number, seen: Seen, isFromRight: boolean): string {
    const wide = WIDE / moments.length;
    const gap = Math.min(3, wide * 0.2);
    const bars = moments.map(({ id, theme, isDark, isKept }, at) => {
        const x = (isFromRight ? moments.length - 1 - at : at) * wide + gap / 2;
        const { window, accent } = { ...USUAL[Number(isDark)], ...paletteOf(theme, isDark) };
        const [y, high] = id === here ? [1, HIGH - 2] : [EDGE, HIGH - EDGE * 2];
        const round = Math.min(4, wide / 4);
        const edge = id === here ? lined(seen.text, 1.5) : lined(seen.text, 1, 0.25);
        return (
            box(x, y, wide - gap, high, round, filled(middle(window))) +
            box(x, y + high - FOOT, wide - gap, FOOT, Math.min(2, round), filled(middle(accent))) +
            box(x, y, wide - gap, high, round, edge) +
            (isKept
                ? disc(x + (wide - gap) / 2, y + (high - FOOT) / 2, Math.min(3, wide / 4), filled(middle(accent)))
                : "")
        );
    });
    return (
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDE} ${n(HIGH)}" width="${WIDE * 2}" ` +
        `height="${HIGH * 2}">${bars.join("")}</svg>`
    );
}

/** Which of `count` bars is at this place, from 0 at the left to 1 at the right. */
export function barAt(across: number, count: number, isFromRight: boolean): number {
    const at = Math.floor(Math.min(0.9999, Math.max(0, across)) * count);
    return isFromRight ? count - 1 - at : at;
}
