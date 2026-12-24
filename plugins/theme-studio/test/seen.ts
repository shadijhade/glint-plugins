// The colors of a theme as Glint shows them, near enough for a test: those it names, and for the others what they
// follow from. In the plugin they come from Glint.

import { colorsOf, isDark, middle, mixed, readable } from "../making/color.ts";
import { paletteOf, type Seen, type Theme } from "../making/theme.ts";

const LIGHT: Seen = {
    window: "#f1eef4",
    sheet: "#ffffff",
    text: "#1f1b24",
    accent: "#db2777",
    folder: "#f4b429",
    red: "#dc2626",
    orange: "#d9730d",
    yellow: "#b98900",
    green: "#16a34a",
    teal: "#0d9488",
    blue: "#2563eb",
    purple: "#7c3aed",
    pink: "#db2777",
};

const DARK: Seen = {
    window: "#1a181d",
    sheet: "#232127",
    text: "#f3f1f5",
    accent: "#f472b6",
    folder: "#f7c04a",
    red: "#f87171",
    orange: "#fb923c",
    yellow: "#facc15",
    green: "#4ade80",
    teal: "#2dd4bf",
    blue: "#60a5fa",
    purple: "#a78bfa",
    pink: "#f472b6",
};

/** All colors of one side of `theme`. */
export function seenOf(theme: Theme, isDarkSide: boolean): Seen {
    const palette = paletteOf(theme, isDarkSide);
    const all: Seen = { ...(isDarkSide ? DARK : LIGHT), ...palette };
    const ground = middle(all.window);
    if (!palette.sheet && palette.window) all.sheet = mixed(ground, "#ffffff", 0.06);
    all.text = readable(all.text, colorsOf(all.sheet), 4.5);
    const rest: Seen = {
        title: all.window,
        sidebar: all.window,
        head: all.sheet,
        toolbar: all.sheet,
        preview: all.sheet,
        panel: all.sheet,
        card: mixed(all.sheet, all.text, 0.05),
        quiet: readable(mixed(all.text, all.sheet, 0.35), [all.sheet], 4.5),
        line: mixed(all.sheet, all.text, 0.14),
        selection: mixed(all.sheet, middle(all.accent), 0.22),
        glow: all.accent,
        patternColor: all.text,
        weatherColor: all.text,
    };
    return { ...rest, ...all };
}
