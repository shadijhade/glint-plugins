// Works on many pictures, a few at once. One that fails doesn't stop the others, and is named at the end.

import { Refused, ui, type Call, type Content, type Item } from "glint";
import { say } from "../words.ts";

/** How many pictures are worked on at once. A photo can have hundreds of megabytes of pixels. */
const AT_ONCE = 4;

/** What came of many pictures so far. */
export interface Outcome {
    /** How many there are to be. It is 0 until the first is begun. */
    of: number;
    made: Set<Item>;
    /** What is wrong with those of which nothing came. */
    failures: Map<Item, string>;
}

export const nothingYet = (): Outcome => ({ of: 0, made: new Set(), failures: new Map() });

/** Those of the `items` that aren't made yet, such as after the person stopped it. */
export const leftOf = (items: readonly Item[], { made }: Outcome): Item[] => items.filter((item) => !made.has(item));

/**
 * Calls `make` for each of the `items` that isn't made yet, with its place among all of them. The `outcome` says what
 * came of them, also when the person stops it halfway.
 */
export async function makeEach(
    { progress }: Pick<Call, "progress">,
    items: readonly Item[],
    outcome: Outcome,
    make: (item: Item, number: number) => Promise<unknown>,
): Promise<void> {
    const { made, failures } = outcome;
    outcome.of = items.length;
    failures.clear();
    await fewAtOnce(items, async (item, number) => {
        if (made.has(item)) return;
        await progress(made.size + failures.size, items.length, item.name);
        try {
            await make(item, number);
            made.add(item);
        } catch (error) {
            failures.set(item, reasonOf(error));
        }
    });
}

/** Calls `work` for each of the `items`, a few at once. Once one of them ends with an error, no other begins. */
export async function fewAtOnce(
    items: readonly Item[],
    work: (item: Item, number: number) => Promise<void>,
): Promise<void> {
    let next = 0;
    const worker = async () => {
        while (next < items.length) {
            const number = next;
            next += 1;
            await work(items[number], number);
        }
    };
    try {
        await Promise.all(Array.from({ length: AT_ONCE }, worker));
    } finally {
        next = items.length;
    }
}

/** What went wrong with a picture, in words for the person. Being stopped and faults in the code go on their way. */
export function reasonOf(error: unknown): string {
    if (error instanceof Refused || (error instanceof Error && error.name === "Error")) return error.message;
    throw error;
}

/** What is shown of an `outcome`, once there is one: how many pictures are there, and what is wrong with the others. */
export function shownOutcome({ of, made, failures }: Outcome): Content {
    if (of === 0) return undefined;
    return [
        ui.note(
            say("{made} of {n} pictures are made", { made: made.size, n: of }),
            failures.size > 0 ? "warn" : "info",
        ),
        shownFailures(failures),
    ];
}

/** A table of the pictures with something wrong, if there are any. */
export function shownFailures(failures: ReadonlyMap<Item, string>): Content {
    return failures.size > 0 && ui.table([say("Picture"), say("What is wrong")], failures);
}

/** Closes the page of a `call` when all pictures are made. */
export function closeWhenAllAreMade({ made, failures }: Outcome, call: Call): void {
    if (failures.size > 0) return;
    call.notify(say("{n} pictures are made", { n: made.size }));
    call.close();
}
