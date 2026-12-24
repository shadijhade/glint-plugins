// Something that the person has copied, or a file of it: a theme for any program that Glint knows, or colors in a text.

import { type Block, type Content, files, type Item, looks, type Theme, ui } from "glint";
import { colorsIn } from "../making/pasted.ts";
import { schemeIn } from "../making/schemes.ts";
import { say } from "../words.ts";
import { type Colored, fromColors, onBothSides, takesPictures } from "./of-picture.ts";
import { type Choice, windows } from "./of-theme.ts";
import type { Side, Studio } from "./studio.ts";

/** What the names of the files end in that a theme is read from. */
const THEMES = ["json", "yaml", "yml", "toml", "conf", "itermcolors", "css", "gpl"];

/** Has the page take the file of a theme that is dropped on it. */
export const takesThemes = (studio: Studio): Block =>
    ui.dropped(say("Begin with this theme"), ([item]) => studio.over(item.name, ofPaste(studio, item)), {
        types: THEMES,
    });

/** The page of what is pasted, or of a file. The window has it as soon as there is something in it. */
export function ofPaste(studio: Studio, file?: Item): Side {
    const { work } = studio;
    let text = "";
    /** What was found, or nothing where there is no theme and no color. */
    let found: Side | undefined;
    /** The looks from the colors that were found last. */
    let colored: Colored | undefined;

    async function read(pasted: string, name: string): Promise<void> {
        const theme = await themeIn(pasted, name || undefined);
        const colors = colorsIn(pasted);
        if (theme) found = ofFound(theme);
        else if (colors.length === 0) found = undefined;
        else found = colored = fromColors(studio, name, colors, { joins: "typed", way: colored?.way() });
        await found?.opens?.();
    }

    /** The page of a theme that was read. */
    function ofFound(theme: Theme): Side {
        const whole = onBothSides(theme);
        const choices = [false, true].map((isDark): Choice => ({ theme: whole, isDark, title: theme.name }));
        const isDark = theme.mode === "dark" || (theme.mode !== "light" && work.isDark);
        let isNew = true;
        return {
            async opens() {
                if (isNew) await work.change(theme.name, () => whole, { isDark });
                isNew = false;
            },
            blocks: () => windows(work, "found", choices),
        };
    }

    async function open(item: Item): Promise<void> {
        text = "";
        await read(await item.text(), item.stem);
        if (!found) throw new Error(say("There is no theme in it"));
    }

    async function pick(): Promise<void> {
        const item = await files.pick(say("A theme"), THEMES);
        if (item) await open(item);
    }

    return {
        async opens() {
            const item = file;
            file = undefined;
            await (item ? open(item) : found?.opens?.());
        },
        blocks: (): Content => [
            takesThemes(studio),
            takesPictures(studio),
            ui.input(say("Colors or a theme"), text, {
                id: "text",
                lines: 5,
                placeholder: say("#264653 #2a9d8f, the web address of a palette, a theme for VS Code…"),
                change: async (typed) => {
                    text = typed;
                    await read(typed, "");
                },
            }),
            // In a column it stays where it is, also while nothing comes after it.
            ui.columns([ui.button(say("Open a file…"), pick, { icon: "folder-open" })]),
            found?.blocks() ?? (text.trim() !== "" && ui.text(say("There is no theme and no color in it"))),
        ],
    };
}

/** The theme that a text is, or nothing if it can't be read as one. */
async function themeIn(text: string, name = say("Pasted")): Promise<Theme | undefined> {
    const read = (text: string) => looks.read(text, name).catch(() => undefined);
    const scheme = schemeIn(text, name);
    return (await read(text.trim().replace(/,$/, ""))) ?? (scheme ? await read(scheme) : undefined);
}
