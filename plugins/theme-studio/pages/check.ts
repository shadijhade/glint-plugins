// How well the look reads: what doesn't, each in its own colors, and one press that mends all of it.

import { app, type Content, looks, type Theme, ui } from "glint";
import { faults, mended, type Pair } from "../making/check.ts";
import { underFiles } from "../making/modes.ts";
import { sampleOf } from "../making/samples.ts";
import type { Seen } from "../making/theme.ts";
import { say } from "../words.ts";
import type { Said, Words } from "./said.ts";
import type { Side, Studio } from "./studio.ts";
import { type Sides, sidesOf, type Work } from "./work.ts";

/** How many of the things that can't be read well are shown of each side. */
const MOST = 6;

/** The colors that Glint itself makes stronger in the window where they can't be read. */
const HELPED = ["text", "quiet", "accent"];

const encoder = new TextEncoder();

/** What can't be read well on a side of a look. */
interface Faults {
    readonly isDark: boolean;
    readonly all: readonly Pair[];
}

const seenIn = (sides: Sides, isDark: boolean): Seen => (isDark ? sides.dark : sides.light);

/** What can't be read well in the look that there is, on each `side` that it is made for: first the one that is seen. */
export function faultsOf(work: Work, side: Words["side"]): Faults[] {
    const sides = side === "both" ? [work.isDark, !work.isDark] : [side === "dark"];
    const [under] = underFiles(work.theme);
    return sides.map((isDark) => ({ isDark, all: faults(seenIn(work.sides, isDark), under) }));
}

/** How many things that are. */
export const countOf = (faults: readonly Faults[]): number => faults.reduce((sum, { all }) => sum + all.length, 0);

export function check({ work }: Studio, said: Said): Side {
    /** The look before it was mended, once it is. */
    let before: Theme | undefined;
    /** The side of it that was hard to read: the one that is seen, if that was. */
    let wasDark = work.isDark;
    let better: Sides = work.sides;

    const faultsNow = () => faultsOf(work, said.words.side);

    const readableNow = (): Theme =>
        faultsNow().reduce((theme, { isDark }) => mended(theme, isDark, seenIn(work.sides, isDark)), work.theme);

    async function mend(): Promise<void> {
        const [was, theme] = [work.theme, readableNow()];
        wasDark = faultsNow().find(({ all }) => all.length > 0)?.isDark ?? work.isDark;
        await work.change(say("Readable"), () => theme);
        before = was;
    }

    const shown = ({ isDark, all }: Faults): Content => [
        ui.text(isDark ? say("In the dark") : say("In the light")),
        all.slice(0, MOST).map((pair) => {
            const colors = [seenIn(work.sides, isDark), seenIn(better, isDark)] as const;
            const words = { text: say(pair.label), font: work.theme.font, isFromRight: app.isRightToLeft };
            return ui.picture(encoder.encode(sampleOf(pair, work.theme, colors, words)), say(pair.label));
        }),
        all.length > MOST && ui.text(say("{n} more", { n: all.length - MOST })),
    ];

    return {
        async opens() {
            before = undefined;
            better = await sidesOf(readableNow());
        },
        blocks() {
            const now = faultsNow();
            const n = countOf(now);
            if (n > 0) {
                return [
                    ui.note(say("{n} things are hard to read", { n }), "warn"),
                    ui.button(say("Make it readable"), mend, { main: true, icon: "wand-sparkles" }),
                    now.some(({ all }) => all.some(({ text }) => HELPED.includes(text))) &&
                        ui.text(
                            say(
                                "These are the theme's own colors. In the window, Glint makes weak text stronger itself.",
                            ),
                        ),
                    now.filter(({ all }) => all.length > 0).map(shown),
                ];
            }
            const isDark = wasDark;
            return [
                ui.note(say("Everything is easy to read"), "good"),
                before &&
                    ui.compare(
                        looks.picture(before, { isDark }),
                        looks.picture(work.theme, { isDark }),
                        say("Before and after"),
                    ),
            ];
        },
    };
}
