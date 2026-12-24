// The page of what is being done: each step, how it ended, and what winget or Scoop wrote meanwhile.

import { ui, type Content, type Page, type Value } from "glint";
import type { Desk } from "./desk.ts";
import { say } from "./words.ts";
import { again, endOf, type Step, type Work } from "./work.ts";

export function working(desk: Desk, work: Work): () => Page {
    const { steps } = work;
    /** The step whose words the person wants to read. */
    let chosen: Step | undefined;

    return () => {
        const running = steps.find(({ state }) => state === "runs");
        const step = chosen ?? running ?? steps.find(({ state }) => state === "failed") ?? steps[0];
        const left = again(work);
        return ui.page(
            say("Programs"),
            work.isOver ? ui.note(endOf(steps), left.length === 0 ? "good" : "warn") : farOf(steps, running),
            ui.table<Step>(
                [
                    { title: say("Program"), value: "name" },
                    { title: say("What"), value: "what" },
                    { title: say("State"), value: stateOf },
                    { title: say("What came of it"), value: "outcome" },
                ],
                steps,
                { pick: "one", picked: chosen ? [chosen] : [], change: ([picked]) => void (chosen = picked) },
            ),
            step.lines.length > 0 && [
                ui.text(`**${say("What was written for {name}", { name: step.name })}**`),
                ui.code(step.lines.join("\n")),
            ],
            work.isOver ? whatNext(desk, work, left) : stopButton(work),
        );
    };
}

function farOf(steps: Step[], running: Step | undefined): Content {
    const done = steps.filter(({ state }) => state === "done" || state === "failed").length;
    return [
        ui.progress(done, steps.length, running && say("{name}: {what}", { name: running.name, what: running.what })),
        ui.text(say("Keep this page open until all is done. Windows can ask for your permission in between.")),
    ];
}

function stateOf({ state }: Step): Value {
    switch (state) {
        case "waits":
            return { chip: say("waits") };
        case "runs":
            return { chip: say("under way"), tone: "info" };
        case "done":
            return { chip: say("done"), tone: "good" };
        case "failed":
            return { chip: say("failed"), tone: "bad" };
        case "left":
            return { chip: say("not begun"), tone: "warn" };
    }
}

const stopButton = (work: Work) =>
    ui.button(say("Stop after this one"), () => void (work.isStopped = true), { off: work.isStopped, icon: "square" });

function whatNext(desk: Desk, work: Work, left: Step[]): Content {
    return [
        ui.button(say("Back"), desk.goBack, { main: left.length === 0, icon: "arrow-left", keys: "Escape" }),
        work.steps.some(({ hasTerms }) => hasTerms) &&
            ui.button(say("Agree to the terms and try again"), () => desk.start(again(work, true)), { icon: "check" }),
        left.length > 0 && ui.button(say("Try the rest again"), () => desk.start(left), { icon: "rotate-ccw" }),
    ];
}
