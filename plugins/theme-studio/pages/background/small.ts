// A look as it is in a small window that shows only what is behind everything.

import type { Use } from "../../making/drawn/index.ts";
import { styleOf, type Theme, withStyle } from "../../making/theme.ts";

/** A sticker that isn't seen: without any, the cover of a look has a large folder on it. */
export const NOTHING = { draw: "circle", on: "head", size: 14, strength: 0 };

/** `theme` with nothing in front of what is behind its window, or behind the folder's name where that is the `use`. */
export function bare(theme: Theme, use: Use = "scene"): Theme {
    const seen = { ...withStyle(theme, { stickers: [NOTHING] }), name: "" };
    if (use === "head") return seen;
    // A cover has the drawing for the header all over it, whether the window shows that or not.
    const drawings = Object.entries(styleOf(theme).drawings ?? {}).filter(([name]) => !/^head(-|$)/.test(name));
    return withStyle(seen, { headCover: "none", drawings: Object.fromEntries(drawings) });
}
