// The colors of the look for other programs: what one looks like in them, and the file that it wants.

import { ui } from "glint";
import { screenOf } from "../making/screens.ts";
import { type Form, FORMS } from "../making/take.ts";
import { say } from "../words.ts";
import { put } from "./put.ts";
import type { Said } from "./said.ts";
import type { Side, Studio } from "./studio.ts";

/** Where each program has its file, by what the forms are called. */
const PLACES: Readonly<Record<string, () => string>> = {
    terminal: () => say("Open the settings as a file, and paste it among the “schemes”"),
    vscode: () => say("Put it into the “themes” folder of an extension of your own"),
    css: () => say("Link it from your page, and write var(--window) for a color"),
    base16: () => say("Hundreds of programs have a builder that reads it"),
    alacritty: () => say("Name it under “import” in alacritty.toml"),
    gimp: () => say("Put it into the “palettes” folder of the program"),
    obsidian: () => say("Put it into the “.obsidian/snippets” folder of your notes, and turn it on under Appearance"),
    tokens: () => say("Open it with a plugin that reads design tokens"),
};

export function elsewhere({ given }: Studio, said: Said): Side {
    let form: Form = FORMS[0];
    return {
        blocks() {
            const { isDark, seen, other } = said.shown;
            const text = form.write(said.theme, seen, isDark, other);
            const label = say(form.label);
            return [
                ui.picture(new TextEncoder().encode(screenOf(form.id, text, seen)), label),
                ui.choice(
                    say("Program"),
                    form.id,
                    FORMS.map(({ id, label }) => ({ value: id, label: say(label) })),
                    { change: (id) => void (form = FORMS.find((one) => one.id === id) ?? form) },
                ),
                ui.button(say("Save the file"), () => put(given, said.words.name, ` ${form.file}`, () => text), {
                    main: true,
                    icon: "file-down",
                }),
                ui.button(say("Copy it"), () => given.copy(text), { icon: "copy" }),
                ui.text(PLACES[form.id]()),
            ];
        },
    };
}
