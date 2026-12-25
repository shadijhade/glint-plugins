// The page of one program: what is known of it, and what can be done with it.

import { isForPerson, store, ui, type Content, type Page } from "glint";
import type { About } from "./about.ts";
import { sourceOf } from "./alike.ts";
import type { Desk } from "./desk.ts";
import { managers } from "./managers.ts";
import { keyOf, type Program } from "./program.ts";
import { say } from "./words.ts";
import { installing, removing, updating } from "./work.ts";

/** Shows what winget or Scoop say of a program. */
export async function look(desk: Desk, program: Program): Promise<void> {
    const about = await ask(desk, program);
    desk.turnTo(() => page(desk, program, about));
}

/** Shows what goes when a program is removed, before it does. */
export async function confirmRemoval(desk: Desk, program: Program): Promise<void> {
    // Without the internet winget says nothing of a program, but still removes it.
    const about = await ask(desk, program).catch((error) => {
        if (!isForPerson(error)) throw error;
    });
    desk.turnTo(removalOf(desk, program, about?.folder));
}

async function ask({ progress }: Desk, program: Program): Promise<About> {
    const manager = managers[program.manager];
    await progress(say("Asking {manager} about “{name}”", { manager: manager.title, name: program.name }));
    return manager.about(program);
}

function page(desk: Desk, program: Program, about: About): Page {
    const here = desk.stock.here(program);
    return ui.page(
        program.name,
        about.description.split("\n").map((line) => line && ui.text`${line}`),
        ui.facts([
            [say("From"), sourceOf(program)],
            [say("On this PC"), here?.version || null],
            ...about.facts,
            [say("Folder"), about.folder || null],
        ]),
        about.links.length > 0 && ui.text(about.links.map(([name, address]) => `[${name}](<${address}>)`).join(" · ")),
        about.notes && ui.code(about.notes),
        about.news && [ui.text(`## ${say("What is new")}`), ui.text(withBreaks(about.news))],
        ui.button(say("Back"), desk.goBack, { icon: "arrow-left", keys: "Escape" }),
        here && ui.button(say("Remove…"), () => desk.turnTo(removalOf(desk, here, about.folder)), { icon: "trash" }),
        here?.newer && [skipButton(desk, here), updateButton(desk, here)],
        !here && ui.button(say("Install"), () => desk.start([installing(program)]), { main: true, icon: "download" }),
    );
}

const updateButton = (desk: Desk, program: Program) =>
    ui.button(say("Update"), () => desk.start(updating([program])), { main: true, icon: "download" });

/** Leaves the program out of the updates for good, or no longer. */
export async function skip({ skipped }: Desk, program: Program): Promise<void> {
    const key = keyOf(program);
    if (!skipped.delete(key)) skipped.add(key);
    await store.set("skipped", [...skipped]);
}

function skipButton(desk: Desk, program: Program): Content {
    const isSkipped = desk.skipped.has(keyOf(program));
    return ui.button(isSkipped ? say("Don't skip it any more") : say("Skip this one"), async () => {
        await skip(desk, program);
        desk.goBack();
    });
}

/** What the page says of the removal of what is in `folder`, and the button that does it. */
function removalOf(desk: Desk, program: Program, folder?: string): () => Page {
    let purges = false;
    const isScoop = program.manager === "scoop";
    // Windows keeps the data of such apps itself, and takes it away with them.
    const isApp = program.source === "msstore" || program.id.startsWith("MSIX\\");
    return () =>
        ui.page(
            say("Remove “{name}”", { name: program.name }),
            ui.facts([
                [say("From"), sourceOf(program)],
                [say("On this PC"), program.version || null],
                [say("Folder"), folder || null],
            ]),
            isScoop
                ? [
                      ui.text(
                          say(
                              "Scoop deletes the program's folder. Its settings stay, for the next time you install it.",
                          ),
                      ),
                      ui.switch(say("Remove its settings, too"), purges, { change: (to) => void (purges = to) }),
                  ]
                : ui.text(
                      isApp
                          ? say("Windows removes it with all that it has saved for itself.")
                          : say("Its own uninstaller does this, and can ask you something. What it saved often stays."),
                  ),
            ui.button(say("Back"), desk.goBack, { icon: "arrow-left", keys: "Escape" }),
            ui.button(say("Remove"), () => desk.start([removing(program, purges)]), { danger: true, icon: "trash" }),
        );
}

/** A text with its lines as they are, which in Markdown would run into one another. */
const withBreaks = (text: string) => text.replaceAll("\n", "  \n");
