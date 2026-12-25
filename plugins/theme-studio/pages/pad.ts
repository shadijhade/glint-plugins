// The pad of the tab "Stickers": a small sign that the person draws cell by cell, with all that they draw it with.

import { type Content, type Sign, ui } from "glint";
import {
    emptyPad,
    flipped,
    type Mirror,
    MIRRORS,
    outlined,
    type Pad,
    pictureOf,
    resized,
    SIZES,
    TOOLS,
    turned,
} from "../making/pixels.ts";
import { say } from "../words.ts";
import { freeBeside, onDrawn, WIDE } from "./pad/beside.ts";
import type { Hand } from "./pad/board.ts";
import type { Desk } from "./pad/desk.ts";
import { boxOf, inkColors, inksFor, numberFrom, OWN, placeOf } from "./pad/inks.ts";
import { newDrawing } from "./pad/uses.ts";
import type { Work } from "./work.ts";

/** What a drag over the pad can do. */
const HANDS: readonly { id: Hand; label: string; icon: Sign }[] = [
    ...TOOLS,
    { id: "move", label: "Move", icon: "move" },
];

const MIRROR_ICONS: Readonly<Record<Mirror, Sign>> = {
    none: "ban",
    sideways: "flip-horizontal-2",
    both: "grid-2x2",
    four: "fan",
    eight: "snowflake",
};

/** The pad itself, and what is needed with each stroke. */
export function padToDraw(work: Work, desk: Desk): Content {
    const { board } = desk;
    const colors = inkColors(work);
    const picture = pictureOf(board.pad, WIDE, colors, {
        isDark: work.isDark,
        mirror: board.mirror,
        free: freeBeside(WIDE),
    });
    return [
        ui.picture(picture, say("The pad"), {
            id: "pad",
            draw: (line, part) => {
                board.draws(
                    line.map(([across, down]) => [onDrawn(across), down] as const),
                    part,
                );
                return part.ends ? desk.changed() : desk.goesOn();
            },
        }),
        ui.tabs(
            board.hand,
            HANDS.map(({ id, label, icon }) => ({ value: id, label: say(label), icon })),
            (hand) => void (board.hand = hand),
        ),
        paintBox(desk, colors),
        withAllOfIt(desk),
    ];
}

/** The colors to draw with. */
function paintBox(desk: Desk, colors: (ink: string) => string): Content {
    const { board } = desk;
    const inks = inksFor(board.pad, desk.own, board.ink);
    const at = desk.hasOwn
        ? OWN
        : Math.max(
              0,
              inks.findIndex(({ ink }) => ink === board.ink),
          );
    return [
        ui.picture(
            boxOf(
                inks.map(({ ink }) => ink),
                colors,
            ),
            say("The colors to draw with"),
            {
                id: "inks",
                handles: [{ ...placeOf(at, inks.length), label: say(inks[at].label), color: colors(inks[at].ink) }],
                move: (_handle, across, down) => {
                    const number = numberFrom(at, across, down, inks.length);
                    [board.ink, desk.hasOwn] = [inks[number].ink, number === OWN];
                },
            },
        ),
        desk.hasOwn &&
            ui.color(say("Your own color"), desk.own, {
                change: (color) => {
                    desk.own = board.ink = color;
                    return desk.keep();
                },
            }),
    ];
}

/** What is done with all of the pad at once. */
function withAllOfIt(desk: Desk): Content {
    const { board, isLast } = desk;
    const small = (label: string, icon: Sign, does: () => void, more: { off?: boolean; keys?: string } = {}) => {
        const press = () => {
            does();
            return desk.changed();
        };
        return ui.button(label, press, { icon, small: true, ...more });
    };
    // While the last thing was done here, these keys are for the pad and not for the look.
    const keys = (keys: string, can: boolean) => ({ off: !can, keys: can && isLast ? keys : undefined });
    const puts = (make: (pad: Pad) => Pad) => () => board.puts(make(board.pad));
    return [
        small(say("Undo a stroke"), "undo-2", () => board.goBack(), keys("Ctrl+Z", board.canGoBack)),
        small(say("Redo a stroke"), "redo-2", () => board.goOn(), keys("Ctrl+Y", board.canGoOn)),
        small(say("Flip"), "flip-horizontal-2", puts(flipped)),
        small(say("Turn"), "rotate-cw", puts(turned)),
        small(
            say("Draw an outline"),
            "square-dashed",
            puts((pad) => outlined(pad, board.ink)),
        ),
        small(say("Begin another one"), "file-plus", () => board.begins(newDrawing("sign", emptyPad(board.pad.size)))),
    ];
}

/** What is set once for a drawing. */
export function padSettings(desk: Desk): Content {
    const { board } = desk;
    return [
        ui.tabs(
            board.mirror,
            MIRRORS.map(({ id, label }) => ({ value: id, label: say(label), icon: MIRROR_ICONS[id] })),
            (mirror) => void (board.mirror = mirror),
        ),
        ui.choice(say("Cells per side"), board.pad.size, SIZES, {
            change: (size) => {
                board.puts(resized(board.pad, size));
                return desk.changed();
            },
        }),
    ];
}
