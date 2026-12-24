// The tools with which an agent changes what a theme says, and takes back what it has changed.

import { styleOf, type Theme } from "../../theme.ts";
import type { Bench } from "../bench.ts";
import type { Taken } from "../changes.ts";
import type { Answer, Tool } from "../desk.ts";
import { listed, quotedAll, SIDES, type SideName, together, troubles } from "../said.ts";
import { LAYERS, MOVES, SPOTS } from "../stickers.ts";
import { allOptions } from "../told.ts";
import { COLORS } from "../values.ts";
import type { View } from "../window/index.ts";
import { flag, number, oneOf, STEP, takes, VIEWS } from "./schema.ts";

/** The most drawings that a theme can have. */
const MOST_DRAWINGS = 64;

/**
 * What an agent wants to have otherwise, as a schema that takes everything: what is wrong in it is said by the tool.
 */
export const CHANGES = {
    type: "object",
    description:
        "Only the options that are to be other than they are now. All others stay. null takes one away, and it is as " +
        "Glint comes. The colors of each side stand in `light` and `dark`, all else beside them. In brackets is what " +
        `Glint has by itself.\n${allOptions()}.\nstickers: a list that takes the place of all that there are, each ` +
        `{ "draw": "own:moon", "on": "${LAYERS.join("|")}", "at": "${SPOTS.join("|")}", "x": 24, "y": 24, ` +
        '"size": 120, "turn": 0, "flip": false, "color": "accent", "strength": 100, ' +
        `"moves": "${MOVES.join("|")}", "mirrors": true, "room": 0, "keepsClear": false }.\ndrawings: { "name": "<svg …>" }, for many ` +
        "small ones at once.",
    properties: Object.fromEntries(
        SIDES.map((side) => [
            side,
            {
                type: "object",
                description:
                    `Colors of the ${side} side as "#rrggbb": ${COLORS.join(", ")}. window, title, sidebar, head, ` +
                    "toolbar, preview, accent, selection and glow can go from one to another: " +
                    '"#1b2430 to #402040 at 90".',
                additionalProperties: true,
            },
        ]),
    ),
    additionalProperties: true,
};

/** What was done of what an agent wanted, and what wasn't. */
export const outcome = ({ refused, notes }: Taken): string =>
    together(
        listed("Glint refuses this, and it is as it was:", refused),
        listed("This is a little otherwise than you wrote it:", notes),
    );

/** What there is to say where a theme would have more drawings than it can. */
export function tooMany(theme: Theme): string {
    const many = Object.keys(styleOf(theme).drawings ?? {}).length;
    if (many <= MOST_DRAWINGS) return "";
    return (
        `A theme can have ${MOST_DRAWINGS} drawings, and these would be ${many}. Take some away first: ` +
        '{ "drawings": { "name": null } }.'
    );
}

/** Whether a look begins from nothing. */
export const ANEW = flag(
    "Takes off everything that the theme says before this, as if there were none: for a new look where another one " +
        "is on. Without it, only what is in `changes` is other than before.",
);

interface Wish {
    readonly changes: Record<string, unknown>;
    readonly step: string;
    readonly anew?: boolean;
    readonly show?: SideName;
    readonly see?: View;
}

export const changing = (bench: Bench): Tool => ({
    name: "change_theme",
    about:
        "Changes the theme, and the person's window at the same moment: colors, shapes, fonts, the header, the " +
        "toolbar, what is behind the window, stickers. Give one larger step at a time, such as all colors of both " +
        "sides, or the header with its font: the person watches, reads the name of the step and can take it back. " +
        "The answer says what Glint refused with the nearest that it takes, which colors it shows otherwise since " +
        "nothing could be read there, and what is hard to read now. With `see` it has a picture too, which saves " +
        "you a call.",
    takes: takes(
        {
            changes: CHANGES,
            step: STEP,
            anew: ANEW,
            show: oneOf(
                "Has the person see this side from now on, such as the dark one for a theme of the night.",
                SIDES,
            ),
            see: oneOf("What you want a picture of afterwards, on the side that is seen: as in `see_theme`.", VIEWS),
        },
        "changes",
        "step",
    ),
    async does({ changes, step, anew, show, see }: Wish): Promise<Answer> {
        const { work } = bench.desk;
        const wanted = await bench.takes(changes, anew);
        const many = tooMany(wanted.into(work.theme));
        if (many) return { text: many };
        if (wanted.done.length === 0) return { text: together("Nothing is changed.", outcome(wanted)) };
        const isOther = await bench.change(step, wanted.into, show && show === "dark");
        const text = together(
            isOther ? `Changed: ${wanted.done.join(", ")}.` : "All of that was so already, so nothing is changed.",
            outcome(wanted),
            troubles(work.theme, work.sides),
        );
        return see ? await bench.shows(text, [{ side: bench.side, view: see }]) : { text };
    },
});

export const undoing = (bench: Bench): Tool => ({
    name: "undo",
    about:
        "Takes back your own last steps, one or more, when they made it worse. Steps of the person stay: only they " +
        "take those back.",
    takes: takes({ steps: number("How many steps. Without it, one.", 1, 50) }),
    async does({ steps = 1 }: { steps?: number }) {
        const undone = await bench.undo(steps);
        if (undone.length === 0) {
            return { text: "Nothing is taken back: the last step isn't yours, or there is none of yours left." };
        }
        const less = undone.length < steps && " The step before those isn't yours, so it stays.";
        return { text: `Taken back: ${quotedAll(undone)}.${less || ""}` };
    },
});
