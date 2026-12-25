// Works on files one after another. One that fails doesn't stop the others, and is named at the end.

import { format, ui, type Call, type Content, type Item, type Place } from "glint";
import { clipOf, type Clip } from "../ffmpeg/clip.ts";
import { make, needFfmpeg, reasonOf, type Command, type Tell } from "../ffmpeg/run.ts";
import { say } from "../words.ts";

/** Files by what is wrong with them. */
export type Failures = Map<Item, string>;

/** How many files are looked into at once. */
const AT_ONCE = 6;

/** Looks into the chosen files. What can't be read is among the failures, unless that is all there is. */
export async function openClips({ items, progress }: Call): Promise<{ clips: Clip[]; failures: Failures }> {
    await needFfmpeg();
    const clips: Clip[] = [];
    const failures: Failures = new Map();
    for (let at = 0; at < items.length; at += AT_ONCE) {
        await progress(at, items.length, items[at].name);
        const opened = items.slice(at, at + AT_ONCE).map(async (file) => {
            try {
                return await clipOf(file);
            } catch (error) {
                failures.set(file, reasonOf(error));
            }
        });
        clips.push(...(await Promise.all(opened)).filter((clip) => clip !== undefined));
    }
    const [reason] = failures.values();
    if (clips.length === 0) throw new Error(reason);
    return { clips, failures };
}

/** A file that is to be made of another. */
export interface Job {
    of: Item;
    /** How long it should become, in seconds. */
    seconds: number;
    work(tell: Tell): Promise<Item>;
}

/** What came of several jobs so far. */
export interface Outcome {
    /** What they were done of, and with which settings. */
    order: string;
    count: number;
    /** The new files, each with the number of its job. */
    made: { number: number; of: Item; file: Item }[];
    /** What is wrong with the others, by the numbers of their jobs. Several of them can be of one file. */
    failures: Map<number, readonly [of: Item, reason: string]>;
}

export const nothingYet = (): Outcome => ({ order: "", count: 0, made: [], failures: new Map() });

/**
 * Does all `jobs`. The `outcome` says what came of them, also when the person stops it halfway. After that, only those
 * are done that are left, unless the `settings` have changed.
 */
export async function doEach(
    jobs: readonly Job[],
    outcome: Outcome,
    { progress }: Pick<Call, "progress">,
    settings?: unknown,
): Promise<void> {
    const order = JSON.stringify([settings, jobs.map(({ of }) => of.path)]);
    if (outcome.order !== order || outcome.made.length === jobs.length) {
        Object.assign(outcome, { ...nothingYet(), order, count: jobs.length });
    }
    const isMade = new Set(outcome.made.map(({ number }) => number));
    const all = jobs.reduce((sum, { seconds }) => sum + seconds, 0);
    let before = 0;
    for (const [number, { of, seconds, work }] of jobs.entries()) {
        if (isMade.has(number)) {
            before += seconds;
            continue;
        }
        outcome.failures.delete(number);
        const tell: Tell = (done, speed) => {
            const left = (all - before - done) / speed;
            const text = speed > 0 ? say("{name}, {time} left", { name: of, time: format.duration(left) }) : of.name;
            return progress(before + Math.min(done, seconds), all, text);
        };
        await tell(0, 0);
        try {
            const file = await work(tell);
            // It is there from now on, also when the person stops this while it is looked at.
            outcome.made.push({ number, of, file });
            await checkLength(file, seconds);
        } catch (error) {
            outcome.failures.set(number, [of, reasonOf(error)]);
            outcome.made = outcome.made.filter((file) => file.number !== number);
        }
        before += seconds;
    }
}

/** Throws when a new file is much too short. ffmpeg doesn't mind when the old one ends before it should. */
async function checkLength(file: Item, seconds: number): Promise<void> {
    const made = (await clipOf(file)).seconds;
    if (made > seconds * 0.9 || made > seconds - 1) return;
    const [short, long] = [made, seconds].map((length) => format.duration(length));
    const text = "Only {short} of {long} could be made. The file breaks off, as after a download that was cut off";
    throw new Error(say(text, { short, long }));
}

/** The place for what is made of a `file`, by a `pattern` such as "{name} cut". */
export function placeFor(file: Item, pattern: string, type: string): Place {
    return file.beside(`${pattern.replace("{name}", () => file.stem)}.${type}`);
}

/** Has ffmpeg write a file. */
export function write(place: Place, command: Command, tell: Tell): Promise<Item> {
    return place.write((path) => make(path, command, tell));
}

/** Closes the page of a `call` when all jobs are done. */
export function closeWhenDone({ made, failures }: Outcome, call: Call): void {
    if (failures.size > 0) return;
    call.notify(say("{n} files are made", { n: made.length }));
    call.close();
}

/** What is shown of an `outcome`, once there is one: how many files are there, and what is wrong with the others. */
export function shownOutcome({ count, made, failures }: Outcome): Content {
    if (count === 0) return undefined;
    const isGood = made.length === count;
    const text = isGood
        ? say("{n} files are made", { n: count })
        : say("{made} of {n} files are made", { made: made.length, n: count });
    // What keeps several files from being made of one is mostly the same, and stands there once.
    return [ui.note(text, isGood ? "good" : "warn"), shownFailures(new Map(failures.values()))];
}

/** A table of the files with something wrong, if there are any. */
export function shownFailures(failures: Failures): Content {
    return failures.size > 0 && ui.table([say("File"), say("What is wrong")], failures);
}
