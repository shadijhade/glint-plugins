// What an agent hears of the look after what it did: what Glint shows otherwise than it was said, and what is hard to
// read.

import { faults } from "../check.ts";
import { underFiles } from "../modes.ts";
import type { Theme } from "../theme.ts";
import type { Sides } from "./desk.ts";
import { movedOn } from "./window/index.ts";

/** The most lines about one thing. Who has more to do begins with these. */
const MOST = 8;

export const SIDES = ["light", "dark"] as const;

export type SideName = (typeof SIDES)[number];

export const sideNamed = (isDark: boolean): SideName => (isDark ? "dark" : "light");

/** `lines` under a title, or nothing where there are none. */
export function listed(title: string, lines: readonly string[]): string {
    if (lines.length === 0) return "";
    const more = lines.length > MOST ? [`and ${lines.length - MOST} more`] : [];
    return [title, ...[...lines.slice(0, MOST), ...more].map((line) => `- ${line}`)].join("\n");
}

/** Some parts of an answer, each apart from the others. */
export const together = (...parts: readonly (string | false | undefined)[]): string =>
    parts.filter(Boolean).join("\n\n");

/** Names of steps or looks, one after another. */
export const quotedAll = (names: readonly string[]): string => names.map((name) => `“${name}”`).join(", ");

/** What of a theme's colors Glint shows as another one, since nothing could be read there. */
export const moved = (theme: Theme, sides: Sides): string[] =>
    SIDES.flatMap((side) => movedOn(theme, side === "dark", sides[side]).map((what) => `${side}: ${what}`));

/** What can't be read well in a theme, on each of its sides. */
export function hard(theme: Theme, sides: Sides): string[] {
    const [under] = underFiles(theme);
    return SIDES.flatMap((side) => {
        const seen = sides[side];
        return faults(seen, under).map(({ label, text, on, ratio, least }) => {
            const colors = `${text} ${seen[text]} on ${on} ${seen[on]}`;
            return `${side}: ${label}: ${colors} has a contrast of ${ratio.toFixed(1)}, and needs ${least}`;
        });
    });
}

/** What there is to say of how a theme is seen and read, or that all is well. */
export function troubles(theme: Theme, sides: Sides): string {
    const [other, weak] = [moved(theme, sides), hard(theme, sides)];
    if (other.length + weak.length === 0) return "Everything can be read well, in the light and in the dark.";
    return together(
        listed("Glint shows these colors otherwise than you wrote them, as nothing could be read there:", other),
        listed("Hard to read now. Mend it with better colors of your own, or with `check_theme`:", weak),
    );
}
