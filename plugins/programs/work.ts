// Has winget and Scoop update, install and remove programs: one after another, as Windows installs only one at a time.
// What fails doesn't stop the others.

import { managers } from "./managers.ts";
import type { Program } from "./program.ts";
import { renews } from "./scoop.ts";
import { NotStarted } from "./terminal.ts";
import { say } from "./words.ts";

/** One thing that is done. */
export interface Step {
    /** The program that it is about, as a person calls it, and what happens to it. */
    name: string;
    what: string;
    manager: Program["manager"];
    args: string[];
    state: "waits" | "runs" | "done" | "failed" | "left";
    /** What there is to say of how it ended. */
    outcome: string;
    hasTerms: boolean;
    /** What winget or Scoop wrote meanwhile. */
    lines: string[];
}

export interface Work {
    steps: Step[];
    /** Whether the person wants no more of it than the step that runs. */
    isStopped: boolean;
    isOver: boolean;
}

/** Winget's name for the Glint that this runs in, and Scoop's. Glint closes when it is updated, so that comes last. */
const GLINT = ["shadijhade.Glint", "glint"];
export const isGlint = ({ id }: Program) => GLINT.includes(id);

function step(name: string, what: string, manager: Program["manager"], args: string[]): Step {
    return { name, what, manager, args, state: "waits", outcome: "", hasTerms: false, lines: [] };
}

export function updating(programs: Program[]): Step[] {
    const last = (program: Program) => Number(isGlint(program));
    return programs
        .toSorted((one, other) => last(one) - last(other))
        .map((program) => {
            const what = say("Update to {version}", { version: program.newer ?? "" });
            return step(program.name, what, program.manager, managers[program.manager].update(program));
        });
}

export const installing = (program: Program) =>
    step(program.name, say("Install"), program.manager, managers[program.manager].install(program));

/** With `purges`, Scoop removes the program's settings, too. */
export const removing = (program: Program, purges: boolean) =>
    step(program.name, say("Remove"), program.manager, [
        ...managers[program.manager].remove(program),
        ...(purges ? ["--purge"] : []),
    ]);

export const renewing = () => step("Scoop", say("Get new lists"), "scoop", renews);

export const addingBucket = (name: string, address: string) =>
    step(name, say("Add this bucket to Scoop"), "scoop", ["bucket", "add", name, address]);

/** How it ended, in one sentence. */
export function endOf(steps: Step[]): string {
    const done = steps.filter(({ state }) => state === "done").length;
    if (done === steps.length) return say("All is done");
    if (steps.length > 1) return say("{done} of {all} are done", { done, all: steps.length });
    const [{ name, outcome }] = steps;
    return say("{name}: {what}", { name, what: outcome });
}

/** The steps of `work` that are not done, to be tried again. With `agrees`, the person agreed to the programs' terms. */
export function again(work: Work, agrees = false): Step[] {
    const left = work.steps.filter(({ state }) => state !== "done");
    const args = (step: Step) => (agrees && step.hasTerms ? [...step.args, "--accept-package-agreements"] : step.args);
    return left.map((old) => step(old.name, old.what, old.manager, args(old)));
}

/** Does the steps. `changed` is called whenever there is something new to see. */
export async function does(work: Work, changed: () => void): Promise<void> {
    for (const step of work.steps) {
        if (work.isStopped) {
            step.state = "left";
            continue;
        }
        step.state = "runs";
        changed();
        await run(step, changed);
        changed();
    }
    work.isOver = true;
    changed();
}

async function run(step: Step, changed: () => void): Promise<void> {
    const heard = (line: string) => {
        step.lines.push(line);
        changed();
    };
    try {
        const ended = await managers[step.manager].does(step.args, heard, step.name);
        const { isDone, text, hasTerms = false, lines } = ended;
        step.state = isDone ? "done" : "failed";
        step.outcome = text;
        step.hasTerms = hasTerms;
        step.lines = lines;
    } catch (error) {
        if (!(error instanceof NotStarted)) throw error;
        step.state = "failed";
        step.outcome = error.message;
    }
}
