// What the commands do with many files: go through them a few at a time, write them with their changes, and move them.

import { itemAt, plan, ui, type Block, type Call, type Data, type Item, type Step } from "glint";
import { edited, type Edit } from "../photo/edit.ts";
import { say } from "../words.ts";

/** The files for which something went wrong, and what that was. */
export type Failures = Map<Item, string>;

/** How many files are looked after at once. */
const AT_ONCE = 8;

/** The most steps of a plan. */
const MOST_STEPS = 10_000;

/**
 * Goes through the `items` a few at a time and gives what `work` makes of each. It says how far that is, and the person can
 * stop it. What goes wrong with a file is kept in `failures`, and the others go on.
 */
export async function goThrough<Into>(
    items: readonly Item[],
    progress: Call["progress"],
    failures: Failures,
    work: (item: Item) => Promise<Into>,
): Promise<Map<Item, Into>> {
    const done = new Map<Item, Into>();
    for (let at = 0; at < items.length; at += AT_ONCE) {
        await progress(at, items.length, items[at].name);
        const some = items.slice(at, at + AT_ONCE).map(async (item) => {
            try {
                return [[item, await work(item)] as const];
            } catch (error) {
                failures.set(item, reasonOf(error));
                return [];
            }
        });
        for (const [item, result] of (await Promise.all(some)).flat()) done.set(item, result);
    }
    return done;
}

/** What a person reads of an error. One that says that they stopped it, or that the code has a fault, goes on. */
function reasonOf(error: unknown): string {
    if (error instanceof Error && error.name === "Error") return error.message;
    throw error;
}

/** Where a photo is written. */
type Target = { write(data: Data): Promise<Item> };

/** The place of the file itself. */
export const over = (item: Item): Target => ({ write: (data) => item.replace(data) });

/** Writes a photo with its `edits`. */
export async function writeEdited(item: Item, edits: readonly Edit[], to: Target): Promise<Item> {
    async function* parts() {
        yield* edited(item, edits);
        // The page may have been open for long. The places of the edits are right only for the file as it was then.
        const now = await itemAt(item.path);
        const isSame = now?.size === item.size && now.modified.getTime() === item.modified.getTime();
        if (!isSame) throw new Error(say("It has changed meanwhile. Choose the command once more"));
    }
    return to.write(parts());
}

/** Has Glint do the `steps`, and gives how many it did. For very many, the person agrees to one plan after another. */
export async function doneOf(steps: readonly Step[], titleOf: (n: number) => string): Promise<number> {
    let done = 0;
    for (let at = 0; at < steps.length; at += MOST_STEPS) {
        const some = steps.slice(at, at + MOST_STEPS);
        const { length } = await plan(titleOf(some.length), some);
        if (!length) break;
        done += length;
    }
    return done;
}

/** Says how many of the files are something else, whatever their names say. */
export const strangeNote = (n: number): Block | false =>
    n > 0 && ui.note(say("{n} files aren't photos that can be read here", { n }));

/** Says for which files something went wrong. It is nothing when all went well. */
export function failuresTable(failures: Failures): Block[] {
    if (!failures.size) return [];
    return [
        ui.note(say("{n} files could not be done", { n: failures.size }), "bad"),
        ui.table([say("File"), say("Why")], failures, { id: "failures" }),
    ];
}

/** What a command says when none of the files is one that it can do something with. */
export function noPhotos(items: readonly Item[]): Error {
    const [first] = items;
    return new Error(
        items.length === 1
            ? say("“{name}” isn't a photo that can be read here", { name: first })
            : say("None of these files is a photo that can be read here"),
    );
}
