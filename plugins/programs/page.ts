// The place "Programs": what there is to choose at its top, and what was chosen below.

import { store, ui, type Content, type Page, type Stay } from "glint";
import { along } from "./along.ts";
import type { Desk } from "./desk.ts";
import { installed } from "./installed.ts";
import { more } from "./more.ts";
import { stockOf } from "./stock.ts";
import { updates } from "./updates.ts";
import { agreeToSources } from "./winget.ts";
import { say } from "./words.ts";
import { does, endOf, type Work } from "./work.ts";
import { working } from "./working.ts";

export async function programs({ show, progress, notify, signal }: Stay): Promise<void> {
    const redraw = () => show();
    const stock = stockOf(redraw);
    /** The page that is in front of the lists. */
    let front: (() => Page) | undefined;

    const desk: Desk = {
        stock,
        skipped: new Set(await store.get("skipped")),
        turnTo: (page) => void (front = page),
        goBack: () => void (front = undefined),
        start(steps) {
            const work: Work = { steps, isStopped: false, isOver: false };
            front = working(desk, work);
            desk.inBackground(finish(work));
        },
        inBackground(task) {
            task.catch((error) => {
                if (!signal.aborted) throw error;
            });
        },
        redraw,
        progress,
    };

    async function finish(work: Work) {
        await does(work, redraw);
        notify(endOf(work.steps));
        await stock.look();
    }

    const lists = sections(desk);
    show(() => (front ?? lists)());
    await stock.look();
}

/** The lists that there are, and the choice between them. */
function sections(desk: Desk): () => Page {
    const contents = { updates: updates(desk), installed: installed(desk), more: more(desk), along: along(desk) };
    const choices = [
        { value: "updates", label: say("Updates") },
        { value: "installed", label: say("Installed") },
        { value: "more", label: say("Get more") },
        { value: "along", label: say("Take along") },
    ] as const;
    let chosen: keyof typeof contents = "updates";
    return () =>
        ui.page(
            say("Programs"),
            ui.choice(say("Show"), chosen, choices, { change: (to) => void (chosen = to) }),
            troubles(desk),
            contents[chosen](),
        );
}

/** What keeps winget or Scoop from saying what they know. */
function troubles({ stock: { winget, scoop, look } }: Desk): Content {
    const agree = async () => {
        await agreeToSources();
        await look();
    };
    return [
        winget.isMissing && [
            ui.note(say("winget isn't on this PC"), "warn"),
            ui.text(
                say(
                    "It comes with “App Installer” from the [Microsoft Store](https://apps.microsoft.com/detail/9nblggh4nns1).",
                ),
            ),
        ],
        winget.isCut &&
            ui.note(
                say(
                    "This winget is old and cuts long names, so programs are missing. Update “App Installer” in the Microsoft Store",
                ),
                "warn",
            ),
        winget.trouble && ui.note(winget.trouble, "bad"),
        scoop.trouble && ui.note(scoop.trouble, "bad"),
        winget.terms && [
            ui.note(say("The sources of winget have terms. It says nothing before you agree to them"), "warn"),
            ui.code(winget.terms),
            ui.button(say("I agree"), agree, { icon: "check" }),
        ],
    ];
}
