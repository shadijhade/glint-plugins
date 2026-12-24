// The tool that says what is wrong with a theme for those who look at it, and mends what can be mended by itself.

import { mended, ready } from "../../check.ts";
import { alike, EYES } from "../../eyes.ts";
import { styleOf, type Theme } from "../../theme.ts";
import type { Bench } from "../bench.ts";
import type { Answer, Sides, Tool } from "../desk.ts";
import { namedBy } from "../names.ts";
import { lost } from "../reading.ts";
import { hard, listed, moved, SIDES, together } from "../said.ts";
import { OWN } from "../values.ts";
import { flag, takes } from "./schema.ts";

/** What an agent can do about a point of {@link ready} that isn't there, where it can do something. */
const DO: Readonly<Record<string, string>> = {
    look: "it looks as Glint does without a theme: give it a look of its own",
    sides: "only one side has colors of its own. That is right for a theme made for one side; else make the other",
    folders: "the folders hardly stand out from what they lie on: another `folder` color",
    known: "there is a color or an option in it that Glint doesn't know: `get_theme` shows it",
    shapes: "there is a drawing in it with more than shapes",
    size: "its file is over 512 KB: simplify the largest drawings",
};

/** The own drawings of a theme that nothing shows. */
function unused(theme: Theme): string[] {
    const { drawings = {}, stickers = [], emblem, folderSign } = styleOf(theme);
    const shown = [emblem, folderSign, ...stickers.map(({ draw }: { draw: string }) => draw)];
    const isShown = (name: string) => shown.includes(OWN + name);
    return Object.keys(drawings).filter((name) => {
        const { use, base } = namedBy(name);
        return use === "sticker" && !isShown(name) && !isShown(base);
    });
}

/** What there is to do about a theme beside what is hard to read. */
function missing(theme: Theme, sides: Sides): string[] {
    const idle = unused(theme);
    return [
        ...ready(theme, sides).flatMap(({ id, isDone }) => (isDone || !DO[id] ? [] : [DO[id]])),
        ...(idle.length > 0 ? [`nothing shows ${idle.join(", ")}: use them, or take them away`] : []),
    ];
}

/** Those who see fewer colors than others. */
const FEWER = EYES.filter(({ id }) => ["no-red", "no-green", "no-blue"].includes(id));

/** Which colors of a theme look the same to some people, though they tell things apart. */
function mixedUp(sides: Sides): string[] {
    return SIDES.flatMap((side) =>
        FEWER.flatMap(({ id, label }) => {
            const pairs = alike(sides[side], id).slice(0, 3);
            if (pairs.length === 0) return [];
            return [`${side}, ${label.toLowerCase()}: ${pairs.map((pair) => pair.join(" and ")).join(", ")}`];
        }),
    );
}

export const judging = (bench: Bench): Tool => ({
    name: "check_theme",
    about:
        "Says what in the theme is hard to read, on both sides, with the colors and their contrast; which words " +
        "have something of your drawings behind them that they are lost in, and where; which colors Glint shows " +
        "otherwise than you wrote them; which signs some people can't tell apart; and what the theme still lacks. " +
        "With `mend` it makes colors that are hard to read as light or as dark as they have to be, as one step, and " +
        "leaves everything else: drawings you mend yourself. Call it before you finish, and after a change of " +
        "colors or of what is behind words.",
    takes: takes({
        mend: flag(
            "Whether what is hard to read is to be mended. Without it, you only hear of it and mend it yourself.",
        ),
    }),
    async does({ mend = false }: { mend?: boolean }): Promise<Answer> {
        const { work, say } = bench.desk;
        const before = hard(work.theme, work.sides).length;
        if (mend && before > 0) {
            const { sides } = work;
            const make = (theme: Theme) =>
                SIDES.reduce((theme, side) => mended(theme, side === "dark", sides[side]), theme);
            await bench.change(say("Readable"), make);
        }
        const { theme, sides } = work;
        const weak = hard(theme, sides);
        const covered = await lost(bench.desk);
        const isMended = mend && before > weak.length;
        return {
            text: together(
                isMended && `Mended: ${before - weak.length} of ${before}. Look at it again with \`see_theme\`.`,
                weak.length + covered.length === 0
                    ? "All words, icons and folders can be seen well, in the light and in the dark."
                    : listed("Hard to read:", weak),
                listed(
                    "Hard to read where something is drawn behind it, as measured in the picture. Move that, make it " +
                        "paler, or lay a soft shade of the ground over it there:",
                    covered,
                ),
                listed(
                    "Glint shows these colors otherwise than you wrote them, as nothing could be read there:",
                    moved(theme, sides),
                ),
                listed("To do:", missing(theme, sides)),
                listed(
                    "Good to know, and no fault: some people can hardly tell these colors apart, so they shouldn't " +
                        "be all that tells two things apart:",
                    mixedUp(sides),
                ),
            ),
        };
    },
});
