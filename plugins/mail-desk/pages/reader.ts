// What is open on a page: a message, a contact or an event, and what was opened from there, each of them with a way back.

import { type Content, type Item, type Showing, ui } from "glint";
import { say } from "../words.ts";

/** Something that fills the page. */
export interface Sheet {
    readonly title: string;
    readonly content: () => Content[];
}

/** What a sheet can do on its page. */
export interface Around extends Showing {
    /** The file that everything is from. What is saved goes beside it. */
    readonly item: Item;
    /** Shows something else in place of the sheet, until the person goes back. */
    readonly put: (sheet: Sheet) => void;
}

/**
 * Shows sheets of what is in the `item`: the last one that was put there, as `top` gives it. The first one leads back
 * where `leave` does, if there is anything.
 */
export function readerOf(item: Item, showing: Showing, leave?: () => void): { around: Around; top: () => Sheet } {
    const sheets: Sheet[] = [];
    const put = (sheet: Sheet) => void sheets.push(sheet);
    const top = (): Sheet => {
        const { title, content } = sheets[sheets.length - 1];
        const goBack = sheets.length > 1 ? () => void sheets.pop() : leave;
        const back = goBack && ui.button(say("Back"), goBack, { icon: "arrow-left", keys: "Escape" });
        return { title, content: () => [back, ...content()] };
    };
    return { around: { ...showing, item, put }, top };
}
