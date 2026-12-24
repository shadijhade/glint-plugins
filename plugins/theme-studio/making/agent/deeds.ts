// What an agent is at, in a few words for the person who watches it: by the tool that it uses, and what it gives that.

import { namedBy, type Named } from "./names.ts";
import type { SideName } from "./said.ts";

/** What an agent gives its tools, as far as it says what it is at. */
interface Given {
    readonly name?: string;
    readonly for?: string;
    readonly side?: SideName | "both";
    readonly what?: string;
    readonly from?: SideName;
    readonly take?: number;
    readonly mend?: boolean;
}

/** What is drawn, by what the drawing is for. */
const DRAWS: Readonly<Record<Named["use"], string>> = {
    scene: "Draws the background",
    head: "Draws the header",
    pattern: "Draws a pattern",
    folder: "Draws the folders",
    file: "Draws the files",
    place: "Draws the icons in the sidebar",
    sticker: "Draws a sticker",
};

/** The drawings with a name of their own that are no stickers. */
const SIGNS: Readonly<Record<string, string>> = {
    emblem: "Draws a sign for the title bar",
    folder_sign: "Draws a sign for the folders",
};

/** What is looked at: a part of the window, or all of it on one of its sides. */
const LOOKS: Readonly<Record<string, string>> = {
    head: "Looks at the header",
    icons: "Looks at the folders and files",
    light: "Looks at it in the light",
    dark: "Looks at it in the dark",
    both: "Looks at it in the light and in the dark",
};

const DEEDS: Readonly<Record<string, (given: Given, seen: SideName) => string>> = {
    read_guide: () => "Reads how a theme is made",
    see_picture: () => "Looks at what you show it",
    see_theme: ({ what = "", side }, seen) => LOOKS[what] ?? LOOKS[side ?? seen],
    get_theme: () => "Looks through the colors and shapes",
    get_drawing: () => "Looks at a drawing again",
    change_theme: () => "Changes colors and shapes",
    draw: ({ name = "", for: use = "" }) => SIGNS[use] ?? DRAWS[namedBy(name).use],
    begin_with: ({ take }) => (take === undefined ? "Looks for ideas" : "Takes one of the ideas"),
    make_drawing: ({ what = "scene" }) => DRAWS[namedBy(what).use],
    add_effect: () => "Lays an effect over everything",
    make_other_side: ({ from }) => (from === "dark" ? "Makes the light side" : "Makes the dark side"),
    check_theme: ({ mend }) => (mend ? "Makes everything easy to read" : "Checks that everything can be read"),
    let_them_choose: () => "Makes looks for you to choose from",
    undo: () => "Takes back what it did last",
    finish: () => "Gives it a name",
};

/** What an agent does with this tool, while the person sees the side that is `seen`. */
export const deedOf = (tool: string, given: Given, seen: SideName): string =>
    DEEDS[tool]?.(given, seen) ?? "Works on the look";
