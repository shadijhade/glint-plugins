// What an agent is told of the Studio before it does anything, and how the person's words get to it.

import { quotedAll, sideNamed } from "./said.ts";

/**
 * What every agent hears once. Some read no more than the first 2,000 letters of it, so what counts most stands first,
 * and how things are done in detail is in the guide.
 */
export const ABOUT = `You are in Glint's Theme Studio. Glint is a file explorer for Windows, and a theme is its whole
look: colors for a light and a dark side, shapes, fonts, the header, pictures behind the window, folders, files,
stickers. Each call of your tools changes the real window at once, in front of the person who asked you. They see every
step and can take it back.

Make them the best theme they have ever seen, not a set of colors:
1. Call read_guide with "start" before anything else, and each other topic before you do what it is about. You can't
   guess how Glint's window works.
2. Find ONE idea: a place at an hour, or a thing that somebody made. Tell it to them in one sentence, and carry it
   through everything.
3. Go from large to small: colors, shapes and fonts of both sides (change_theme), then a drawing behind the header,
   folders, files and places (draw), then a quiet scene or pattern, one sticker, an emblem.
4. After each larger step look at the picture as a strict art director who hasn't made it. Find what is weakest, mend
   it, look again. Look at both sides.
5. check_theme, then finish.

Between calls say in one short sentence what you do, in the person's language and in plain words: no names of options,
no lists, no code. For a small wish do just that and keep the rest. What they change themselves meanwhile an answer
tells you: keep it. If there are really different ways to go, let_them_choose once, early. Else decide yourself.

You can't save, export or share a theme: the person does. You need no files, no shell and no web. Never put brands,
logos, known characters, or words and pictures of others into a theme: take the feeling of them and make something of
your own.`;

/** What an agent has to know beside the person's words. */
export interface Around {
    /** The language of Glint's windows, such as "pt-BR". */
    readonly language: string;
    readonly isDark: boolean;
    /** Whether they go on with what the same agent has made. */
    readonly goesOn: boolean;
    /** Whether there is a look on that isn't Glint's own, and its name if it has one. */
    readonly hasLook: boolean;
    readonly name: string;
    /** What they have written before this, if the agent was stopped at that and knows nothing of it any more. */
    readonly before?: readonly string[];
    /** Whether they show a picture with it, or several. */
    readonly hasPictures?: boolean;
    /** Whether they give the agent as long as it needs. */
    readonly isLong?: boolean;
}

/** What the agent does first where there is a picture to see. */
const SEES = "They show you a picture with it: call see_picture before you choose anything. ";

/** What the agent does with all the time that it gets. */
const LONG =
    'They give you as long as you need, and want the most that a theme can be: read the topic "masterpiece" right after ' +
    '"start", and do all that it says. ';

/** What the person wrote, as an agent gets it. */
export function wishOf(words: string, around: Around): string {
    const { language, isDark, goesOn, hasLook, name, before = [], hasPictures, isLong } = around;
    const sees = `They see its ${sideNamed(isDark)} side now.`;
    const shows = hasPictures ? SEES : "";
    if (goesOn) {
        return (
            `${words.trim()}\n\n---\n${shows}The person goes on from the look as it is now. ${sees} Keep all that they don't ` +
            "speak of, look at what you have changed, and finish again when you are done."
        );
    }
    const spoken = new Intl.DisplayNames(["en"], { type: "language" }).of(language) ?? language;
    const on = hasLook
        ? `${name ? `The theme “${name}”` : "A look without a name"} is on. If the wish is about that one, change it ` +
          "and keep the rest. If it is about something else, begin with `anew` in `change_theme`."
        : "There is no theme on yet, so you begin from Glint's own look.";
    const since =
        before.length > 0
            ? `Before this they asked for ${quotedAll(before)}, and an agent has begun with that and was stopped. `
            : "";
    return (
        `${words.trim()}\n\n---\nThis was written in Glint's Theme Studio by the person whose window it is. ` +
        `${shows}${since}${on} ${sees} ${isLong ? LONG : ""}` +
        `Glint speaks ${spoken} to them: write in the language of their words, and give the theme a name in it. ` +
        'Work with the tools of the Theme Studio alone, and begin with read_guide "start".'
    );
}
