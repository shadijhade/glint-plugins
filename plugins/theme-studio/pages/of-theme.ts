// Themes that are there already, to begin with: those that the person has saved, and those that others have shared. How the
// pages of the beginning show looks to choose from is here too.

import { type Block, looks, type Theme, ui } from "glint";
import { textOfLook } from "../making/theme.ts";
import { say } from "../words.ts";
import { alone } from "./alone.ts";
import type { Side, Studio } from "./studio.ts";
import type { Work } from "./work.ts";

/** A look that can be put on, as it is seen on one of its sides. */
export interface Choice {
    theme: Theme;
    isDark: boolean;
    /** What it is called here, and in the history once it was put on. */
    title: string;
    detail?: string;
}

/** What looks are like, whatever side they are for and is behind them. Some have large drawings, and none ever changes. */
const texts = new WeakMap<Theme, string>();

function textOf(theme: Theme): string {
    const text = texts.get(theme) ?? textOfLook({ ...theme, mode: undefined, backdrop: undefined });
    texts.set(theme, text);
    return text;
}

/** Puts a look on. */
const put = (work: Work, { title, theme, isDark }: Choice) => work.change(title, () => theme, { isDark });

/**
 * Looks as small windows. The one that is on is marked, and a press puts another one on, or does what `wear` says. Where it
 * puts them on, a right click takes one part alone.
 */
export function windows<One extends Choice>(
    work: Work,
    id: string,
    choices: readonly One[],
    wear?: (choice: One) => unknown,
    size: "medium" | "large" = "medium",
): Block {
    const { backdrop } = work.theme;
    // One that says nothing of what is behind the window leaves that as it is.
    const isOn = ({ theme }: One) => (theme.backdrop ?? backdrop) === backdrop && textOf(theme) === textOf(work.theme);
    const same = choices.filter(isOn);
    const on = same.find(({ isDark }) => isDark === work.isDark) ?? same[0];
    return ui.tiles(choices, {
        id,
        size,
        pick: "one",
        picked: on ? [on] : [],
        picture: ({ theme, isDark }) => looks.picture(theme, { isDark }),
        title: ({ title }) => title,
        detail: ({ detail }) => detail ?? "",
        change: ([choice]) => choice && (wear ? wear(choice) : put(work, choice)),
        menu: wear ? [] : alone(work, ({ theme }) => theme),
    });
}

/** `text` as it is compared: without capitals, and without marks on its letters. */
const folded = (text: string): string => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Whether each word of `text` is in what `theme` says of itself. */
function isFound({ name, author, about, tags }: Theme, text: string): boolean {
    const said = folded([name, author, about, ...(tags ?? [])].join(" "));
    return folded(text)
        .split(/\s+/)
        .every((word) => said.includes(word));
}

/** All themes that are there, and a line to find one by a word. */
export function ofTheme({ work }: Studio): Side {
    let own: Choice[] = [];
    let shared: Choice[] = [];
    let text = "";

    const choiceOf = (theme: Theme): Choice => ({
        theme,
        isDark: theme.mode === "dark" || (theme.mode !== "light" && work.isDark),
        title: theme.name,
        detail: theme.author ? say("by {author}", { author: theme.author }) : undefined,
    });

    return {
        async opens() {
            const all = await Promise.all([looks.saved(), looks.shared()]);
            [own, shared] = all.map((themes) => themes.map(choiceOf));
        },
        blocks() {
            const [mine, theirs] = [own, shared].map((all) => all.filter(({ theme }) => isFound(theme, text)));
            const has = own.length + shared.length > 0;
            return [
                has &&
                    ui.input(say("Find a theme"), text, {
                        placeholder: say("A name, a color, a word…"),
                        change: (typed) => void (text = typed),
                    }),
                mine.length > 0 && [ui.text(`### ${say("Yours")}`), windows(work, "own", mine)],
                theirs.length > 0 && [ui.text(`### ${say("From others")}`), windows(work, "shared", theirs)],
                !has && ui.text(say("You haven't saved a theme yet")),
                has && mine.length + theirs.length === 0 && ui.text(say("Nothing matches that")),
                shared.length === 0 &&
                    ui.text(say("Open the theme gallery once, and the themes that others have shared are here too")),
            ];
        },
    };
}
