// Works on several files, one after another. One that fails doesn't stop the others, and is named at the end.

import { isForPerson, ui, type Call, type Content, type Item } from "glint";
import { inMemory } from "../memory.ts";
import type { Pause } from "../pause.ts";
import { say } from "../words.ts";

/** What came of several files so far. */
export interface Outcome {
    of: number;
    done: number;
    /** What is wrong with those of which nothing came. */
    readonly failures: Map<Item, string>;
}

export const nothingYet = (): Outcome => ({ of: 0, done: 0, failures: new Map() });

/** Calls `work` for each of the `items`. The `outcome` says what came of them, also when the person stops it. */
export async function forEach(
    { progress }: Pick<Call, "progress">,
    items: readonly Item[],
    outcome: Outcome,
    work: (item: Item, pause: Pause) => Promise<unknown>,
): Promise<void> {
    outcome.of = items.length;
    outcome.done = 0;
    outcome.failures.clear();
    for (const [number, item] of items.entries()) {
        const pause: Pause = (done, of) => progress(number + done / of, items.length, item.name);
        await pause(0, 1);
        try {
            await inMemory(() => work(item, pause));
            outcome.done += 1;
        } catch (error) {
            if (!isForPerson(error)) throw error;
            outcome.failures.set(item, error.message);
        }
    }
}

/** What is shown of files that were to be written, as long as not all of them are. */
export function shownOutcome({ of, done, failures }: Outcome): Content {
    if (done === of) return undefined;
    return [
        ui.note(say("{done} of {n} files are written", { done, n: of }), failures.size > 0 ? "warn" : "info"),
        failures.size > 0 && ui.table([say("File"), say("What is wrong")], failures),
    ];
}

/** Closes the page of a `call` when all files are written. */
export function closeWhenAllAreWritten({ done, failures }: Outcome, call: Call): void {
    if (failures.size > 0) return;
    call.notify(say("{n} files are written", { n: done }));
    call.close();
}
