// The part of the tab "Stickers" with several stickers at once: small windows of the look with them on, to choose from.

import { type Content, looks, type Stay, ui } from "glint";
import { newSeed } from "../../making/chance.ts";
import { isSame, styleOf, type Theme, withStyle } from "../../making/theme.ts";
import { say } from "../../words.ts";
import type { Work } from "../work.ts";
import { arranged, cleared, type Signs, signsByChance, type Way, WAYS } from "./arranged.ts";
import type { Desk } from "./desk.ts";
import { type Drawing, having, MOST_STICKERS, swept } from "./uses.ts";

/** How large a small window is beside the one that somebody works in. */
const SMALL = 0.6;

/** `theme` for a small window: with stickers that are as small, and without the drawings that none of them shows. */
function small(theme: Theme): Theme {
    const { stickers = [], drawings = {} } = styleOf(theme);
    const shown = new Set(stickers.map(({ draw }: { draw: string }) => draw));
    const left = Object.entries(drawings).filter(([name]) => shown.has(`own:${name}`));
    return withStyle(theme, {
        drawings: Object.fromEntries(left),
        stickers: stickers.map(
            ({ x = 24, y = 24, size = 120, ...sticker }: { x?: number; y?: number; size?: number }) => ({
                ...sticker,
                x: Math.round(x * SMALL),
                y: Math.round(y * SMALL),
                size: Math.max(12, Math.round(size * SMALL)),
            }),
        ),
    });
}

/** The drawing as what is stuck on. */
const signsOf = ({ name, pad }: Drawing): Signs => ({
    large: [[`own:${name}`, 1]],
    small: [`own:${name}`],
    cells: pad.size,
});

/** The small windows, and what they are made of. `put` has the look be what is made of it. */
export function several(
    work: Work,
    put: (make: (theme: Theme) => Theme) => Promise<void>,
    { notify }: Stay,
): (desk: Desk) => Content {
    let seed = newSeed();
    let isOwn = false;

    /** Has the look be what is made of it, and says so when not all stickers have room. */
    async function fills(make: (theme: Theme) => Theme): Promise<void> {
        await put(make);
        // It is no error: that would come again with each press, for as long as the tile is ticked.
        const { stickers = [] } = styleOf(work.theme);
        if (stickers.length === MOST_STICKERS) notify(say("There is room for {n} stickers", { n: MOST_STICKERS }));
    }

    return ({ board: { drawing } }) => {
        const made = (theme: Theme, way: Way): Theme => {
            const own = seed + WAYS.indexOf(way);
            if (!isOwn) return swept(arranged(theme, way, signsByChance(own), own));
            return swept(arranged(having(theme, drawing), way, signsOf(drawing), own));
        };
        const all = WAYS.map((way) => ({ way, look: made(work.theme, way) }));
        const [on] = all.filter(({ look }) => isSame(look, work.theme));
        return [
            ui.text(`### ${say("Several at once")}`),
            ui.tabs(
                isOwn ? "own" : "others",
                [
                    { value: "others", label: say("Pictures that go together") },
                    { value: "own", label: say("Your drawing") },
                ],
                (value) => void (isOwn = value === "own"),
            ),
            ui.tiles(all, {
                id: "ways",
                size: "medium",
                pick: "one",
                picked: on ? [on] : [],
                title: ({ way }) => say(way.label),
                picture: ({ look }) => looks.picture(small(look), { isDark: work.isDark }),
                // A press on the one that is there takes it away. The second of two presses leaves it.
                change: ([one]) =>
                    one ? fills((theme) => made(theme, one.way)) : on && put((theme) => swept(cleared(theme, on.way))),
                open: ({ way }) => fills((theme) => made(theme, way)),
            }),
            ui.button(say("Others"), () => void (seed = newSeed()), { icon: "dices" }),
        ];
    };
}
