// How an agent gets into the studio that Glint doesn't start itself: what to put where, for each of the usual programs,
// and who is here by now.

import { format, ui } from "glint";
import { type Program, PROGRAMS } from "../../making/agent/programs.ts";
import { say } from "../../words.ts";
import type { Side, Studio } from "../studio.ts";
import { sessionOf } from "./session.ts";

/** What one does with the text that a program wants. */
function toDo({ name, file = "", menu, language }: Program): string {
    if (!language) return say("Type this once in a terminal");
    if (!name) return say("Most programs that can use an MCP server take this in their settings");
    if (menu) return say("Choose {menu} there, and put this into the file that it shows", { menu });
    if (language === "toml") return say("Put this at the end of the file {file}", { file });
    return say("Put this into the file {file}", { file });
}

/** What to put where for an agent that Glint doesn't start. */
export function connect(studio: Studio): Side {
    const session = sessionOf(studio);
    let program = PROGRAMS[0];
    /** The text that was copied last. */
    let copied = "";

    return {
        opens: () => session.open(),
        blocks() {
            const { way, here, talk } = session;
            if (!way) return null;
            const text = program.write(way);
            const isCopied = copied === text;
            return [
                here.length > 0 && ui.note(say("Connected: {names}", { names: format.list(here) }), "good"),
                talk?.isAtWork &&
                    ui.button(say("Watch {agent}", { agent: talk.name }), () => studio.back(), { icon: "eye" }),
                ui.choice(
                    say("The program with your agent"),
                    program.id,
                    PROGRAMS.map(({ id, name }) => ({ value: id, label: name ?? say("Another program") })),
                    { change: (id) => void (program = PROGRAMS.find((one) => one.id === id) ?? program) },
                ),
                ui.plain(toDo(program)),
                ui.code(text, program.language),
                ui.button(
                    isCopied ? say("Copied") : say("Copy it"),
                    async () => {
                        await studio.given.copy(text);
                        copied = text;
                    },
                    { main: true, icon: isCopied ? "check" : "copy" },
                ),
                program.language === "json" &&
                    ui.text(say("If the file has a list of servers already, add only the part “theme-studio” to it")),
                ui.text(say("Then start the program again, and tell your agent there what Glint should look like")),
                ui.text(say("It can change the look as long as the studio is open here, and you see each step")),
            ];
        },
    };
}
