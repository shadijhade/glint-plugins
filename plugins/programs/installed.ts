// The list "Installed": all programs on this PC.

import { ui, type Content } from "glint";
import { sourceOf } from "./alike.ts";
import type { Desk } from "./desk.ts";
import { confirmRemoval, look } from "./look.ts";
import { menuOf } from "./menu.ts";
import type { Program } from "./program.ts";
import { say } from "./words.ts";

export function installed(desk: Desk): () => Content {
    const { stock } = desk;
    let filter = "";
    let chosen: Program | undefined;

    const fits = ({ name, id }: Program) =>
        filter
            .toLowerCase()
            .split(/\s+/)
            .every((word) => `${name} ${id}`.toLowerCase().includes(word));

    return () => {
        const all = stock.programs();
        const shown = all.filter(fits);
        const program = shown.find((program) => program === chosen);
        return [
            stock.isAsked() && ui.progress(say("Asking what is installed")),
            ui.input(say("Find"), filter, {
                placeholder: say("A part of the name"),
                change: (text) => void (filter = text),
            }),
            ui.table<Program>(
                [
                    { title: say("Program"), value: "name" },
                    { title: say("Version"), value: "version" },
                    { title: say("From"), value: sourceOf },
                ],
                shown,
                {
                    pick: "one",
                    picked: program ? [program] : [],
                    change: ([picked]) => void (chosen = picked),
                    open: (program) => look(desk, program),
                    menu: menuOf(desk),
                },
            ),
            ui.text(say("{n} of {all} programs", { n: shown.length, all: all.length })),
            ui.button(say("Show more"), () => program && look(desk, program), { off: !program, icon: "info" }),
            ui.button(say("Remove…"), () => program && confirmRemoval(desk, program), {
                off: !program,
                icon: "trash",
            }),
        ];
    };
}
