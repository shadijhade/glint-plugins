// What an agent can read about themes, by topics: each is short enough to be read at once.

import { colors } from "./guide/colors.ts";
import { drawing } from "./guide/drawing.ts";
import { example, night } from "./guide/example.ts";
import { figures } from "./guide/figures.ts";
import { icons } from "./guide/icons.ts";
import { masterpiece } from "./guide/masterpiece.ts";
import { options } from "./guide/options.ts";
import { start } from "./guide/start.ts";
import { stickers } from "./guide/stickers.ts";

/** A topic: when it is to be read, and what it says. */
interface Topic {
    readonly when: string;
    text(): string;
}

/** All topics, in the order in which they are needed. */
export const GUIDE: Readonly<Record<string, Topic>> = {
    start: {
        when: "first of all: what the window is made of, how to find an idea, and in which order to work",
        text: start,
    },
    colors: { when: "before the first colors: what each is for, and how a palette holds together", text: colors },
    options: { when: "with the colors: every other option, what each does, and which go together", text: options },
    drawing: {
        when: "before you draw behind the header or the window: what Glint takes, and where it is seen",
        text: drawing,
    },
    figures: { when: "before you draw a person, an animal or a machine, wherever it goes", text: figures },
    icons: { when: "before you draw folders, files and places", text: icons },
    stickers: { when: "before you put something on the window, or make its emblem", text: stickers },
    example: {
        when: "before your first head: a whole theme with its drawings, call by call, a painted toy by day",
        text: example,
    },
    example_night: { when: "the same for a theme of the night, with lamps, beams and depth", text: night },
    masterpiece: {
        when: "when the person wants the most that a theme can be, and gives you the time for it",
        text: masterpiece,
    },
};
