// The look as other people see it: those who see fewer colors or nothing sharply, and everybody in bright sun.

import { app, format, looks, pictureOf, type Seen as Shown, type Theme, ui } from "glint";
import { middle } from "../making/color.ts";
import { alike, type Eye, EYES, seenThrough, through } from "../making/eyes.ts";
import { ALONE, drawnWindow } from "../making/poster.ts";
import { alikeOf } from "../making/samples.ts";
import { say } from "../words.ts";
import type { Side, Studio } from "./studio.ts";

/** How many pairs of signs that look alike are shown. */
const MOST = 5;

/** What each of the colors is called. */
const NAMES: Readonly<Record<string, () => string>> = {
    red: () => say("Red"),
    orange: () => say("Orange"),
    yellow: () => say("Yellow"),
    green: () => say("Green"),
    teal: () => say("Teal"),
    blue: () => say("Blue"),
    purple: () => say("Purple"),
    pink: () => say("Pink"),
    accent: () => say("Accent"),
    folder: () => say("Folders"),
};

/** The eye for which nothing is sharp. All others only see other colors. */
const BLUR = "blur";

/** How few pixels a window has in which nothing small is left. */
const FEW = [64, 40] as const;

const encoder = new TextEncoder();

export function eyes({ work }: Studio): Side {
    let chosen: Eye = EYES[0];

    /** The look for everybody, and for those with other eyes. */
    function bothFor({ id }: Eye): readonly [before: Shown, after: Shown] {
        if (id === BLUR) {
            // What Glint draws can't be blurred, so that this window is drawn here.
            const window = pictureOf(encoder.encode(drawnWindow(work.theme, work.seen)));
            return [window, window.resize(...FEW).resize(ALONE.wide, ALONE.high)];
        }
        const seen = (theme: Theme) => looks.picture(theme, { isDark: work.isDark });
        return [seen(work.theme), seen(seenThrough(work.theme, id, work.sides))];
    }

    /** Which signs can't be told apart then, each pair in the colors that they are seen in. */
    function mixedUp({ id }: Eye) {
        const rows = alike(work.seen, id)
            .slice(0, MOST)
            .map(([one, other]) => {
                const [first, second] = [one, other].map((key) => through(id, middle(work.seen[key])));
                const text = format.list([NAMES[one](), NAMES[other]()]);
                return [first, second, { text, font: work.theme.font, isFromRight: app.isRightToLeft }] as const;
            });
        if (rows.length === 0) return ui.note(say("The icons can still be told apart"), "good");
        return [
            ui.text(say("What looks alike this way")),
            ui.picture(
                encoder.encode(alikeOf(rows, work.theme, work.seen)),
                format.list(rows.map(([, , { text }]) => text)),
            ),
        ];
    }

    return {
        blocks: () => [
            ui.tabs(
                chosen.id,
                EYES.map(({ id, label, icon }) => ({ value: id, label: say(label), icon })),
                (value) => void (chosen = EYES.find(({ id }) => id === value) ?? chosen),
            ),
            ui.compare(...bothFor(chosen), say(chosen.label)),
            ui.text(say(chosen.detail)),
            chosen.id !== BLUR && mixedUp(chosen),
        ],
    };
}
