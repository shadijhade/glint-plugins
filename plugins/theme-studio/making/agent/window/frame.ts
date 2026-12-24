// A window while it is drawn: how large it is, and the colors of its parts.

import { type Look, lookOf } from "../../poster/look.ts";
import type { Seen, Theme } from "../../theme.ts";
import { type Tone, type Tones, tonesOf } from "./tones.ts";

/**
 * How large the window is that is drawn: as small as many have it, so that nothing is counted on that they don't see.
 */
export const WINDOW = { wide: 1040, high: 660 };

export interface Frame {
    readonly look: Look;
    readonly tones: Tones;
    readonly wide: number;
    readonly high: number;
    /** What is in Glint's own window and only hinted at here, in words for who looks at the picture. */
    readonly hinted: Set<string>;
    /** What is of glass and lies right on the window: the way round it, and its shadow. */
    readonly panes: { readonly way: string; readonly shade: string }[];
}

/** What there is to know to draw one side of `theme`, whose colors Glint has `seen`. */
export function frameOf(theme: Theme, isDark: boolean, seen: Seen, wide: number, high: number): Frame {
    const own = lookOf(theme, seen);
    // Glass has an edge all round it, so no tab goes on into a sheet of it: they are over it then.
    const { glass, sheet, tabs } = own.style;
    const isOver = glass === "all" && sheet !== "open" && tabs === "folder";
    const look = { ...own, style: isOver ? { ...own.style, tabs: "top" } : own.style, isDark };
    return { look, tones: tonesOf(look), wide, high, hinted: new Set(), panes: [] };
}

/** `look` with the colors of one part of the window, for what is drawn on it. */
export function lookIn({ look }: Frame, tone: Tone): Look {
    const { seen } = look;
    const [, second] = seen.accent.split(" to ");
    const { text, quiet, folder, panel, round: window, ground: sheet } = tone;
    const accent = second ? `${tone.accent} to ${second}` : tone.accent;
    return { ...look, seen: { ...seen, text, quiet, folder, panel, window, sheet, accent } };
}
