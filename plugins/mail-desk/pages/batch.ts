// What the commands do with many things: one after another or a few at a time, and what goes wrong with one of them doesn't
// stop the others.

import { type Content, isForPerson, type Item, type Place, type Showing, ui, type View } from "glint";
import { say } from "../words.ts";

/** What went wrong: the file, or the subject of a message in a mailbox, and what is wrong with it. */
export type Failures = [what: Item | string, problem: string][];

/** Notes what is wrong. What Glint says of a file begins with its name, and that stands beside it already. */
export function note(failures: Failures, what: Item | string, { message }: Error): void {
    const name = typeof what === "string" ? "" : `${what.name}: `;
    failures.push([what, message.startsWith(name) ? message.slice(name.length) : message]);
}

/** What the `work` gives, or nothing where it goes wrong, which the `failures` then have. */
export async function tried<Of>(
    failures: Failures,
    what: Item | string,
    work: () => Promise<Of>,
): Promise<Of | undefined> {
    try {
        return await work();
    } catch (error) {
        if (!isForPerson(error)) throw error;
        note(failures, what, error);
        return undefined;
    }
}

/** How many files are read at once. */
const AT_ONCE = 8;

/** Does the `work` for all `things`, a few at a time, and gives what comes of it in the order of the things. */
export async function* resultsOf<Of, Result>(
    things: AsyncIterable<Of> | Iterable<Of>,
    work: (thing: Of) => Promise<Result>,
): AsyncGenerator<Result> {
    let some: Of[] = [];
    for await (const thing of things) {
        some.push(thing);
        if (some.length < AT_ONCE) continue;
        yield* await Promise.all(some.map(work));
        some = [];
    }
    yield* await Promise.all(some.map(work));
}

/** Keeps in `picked` what is ticked `now` of the rows that are `shown`. All others stay as they were. */
export function tick<Of>(picked: Set<Of>, shown: readonly Of[], now: readonly Of[]): void {
    for (const row of shown) picked.delete(row);
    for (const row of now) picked.add(row);
}

export const failuresOn = (failures: Failures): Content =>
    failures.length > 0 && [
        ui.note(say("{n} problems", { n: failures.length }), "bad"),
        ui.table([say("File"), say("Problem")], failures),
    ];

/** Where something new goes: beside the first of the chosen files, or into the first of the folders. */
export const placeOf = ([first]: readonly Item[], name: string): Place =>
    first.isFolder ? first.inside(name) : first.beside(name);

/** Gives a folder that is made when the first file goes into it, so that none stays empty where all of them fail. */
export function folderAt(place: () => Place | Promise<Place>): () => Promise<Item> {
    let folder: Promise<Item> | undefined;
    const make = async () => (await place()).makeFolder();
    return () => (folder ??= make());
}

/** In milliseconds. */
const LEAST_PAUSE = 300;

/**
 * Shows a page while the `work` finds what stands on it. The work calls `found` when there is something new, and
 * `refresh` takes that into the page, but not so often that it needs much of the time. Whoever stops the work has what was
 * found until then.
 */
export async function showWhile(
    { show }: Showing,
    view: View,
    refresh: () => void,
    work: (found: () => void) => Promise<void>,
): Promise<void> {
    show(view);
    let next = 0;
    const found = () => {
        const now = performance.now();
        if (now < next) return;
        refresh();
        show();
        const end = performance.now();
        next = end + LEAST_PAUSE + (end - now) * 10;
    };
    try {
        await work(found);
    } finally {
        refresh();
    }
}
