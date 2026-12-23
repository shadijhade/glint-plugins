// Photos and when they were taken, for the commands that name and sort files by that.

import { ui, type Block, type Call, type Item, type Value } from "glint";
import { summaryOf } from "../photo/summary.ts";
import { clockTimeIn, clockTimeOf, type ClockTime } from "../photo/when.ts";
import { say } from "../words.ts";
import { goThrough, type Failures } from "./files.ts";

/** Files that belong together, because only their ends differ: a photo, its raw file, and what a program notes beside it. */
export interface Shot {
    readonly items: readonly Item[];
    /** The folder they are in, and what their names begin with. */
    readonly parent: string;
    readonly stem: string;
    /** When it was taken, if the photo says that. */
    readonly taken?: ClockTime;
}

/** A shot with the time that it is named and sorted by. */
export interface Dated extends Shot {
    readonly time: ClockTime;
    /** What says that time. */
    readonly by: "photo" | "name" | "file";
}

/** What the names of photos end in. */
const PHOTOS = /\.(?:jpe?g|png|webp|hei[cf]|hif|avif|tiff?|dng|cr[23]|nef|nrw|arw|srf|sr2|orf|rw2|pef|raf|srw)$/i;

/**
 * A day in a name, and the time that can follow it: "IMG_20260503_071409", "Screenshot 2026-05-03 at 07.14.09",
 * "signal-2026-05-03-07-14-09-123". Behind a day there can also be a count, so a time has all of its six digits.
 */
const IN_NAME =
    /(?<!\d)((?:19|20)\d\d[-_.]?\d\d[-_.]?\d\d)(?:(?:[-_. T]| at )?(\d\d[-_.]?\d\d[-_.]?\d\d)\d{0,3})?(?!\d)/;

/** Finds the photos among `items`, or in the folder that they are, and reads when they were taken. */
export async function shotsIn(
    items: readonly Item[],
    progress: Call["progress"],
    failures: Failures,
): Promise<readonly Shot[]> {
    const files = (await Promise.all(items.map((item) => (item.isFolder ? filesIn(item) : [item])))).flat();
    const groups = Map.groupBy(files, (item) => `${item.parent}\\${stemOf(item)}`.toLowerCase());
    const shots = Array.from(groups.values()).filter((group) => group.some(({ name }) => PHOTOS.test(name)));
    const photos = shots.flat().filter(({ name }) => PHOTOS.test(name));
    const read = await goThrough(photos, progress, failures, async (item) => (await summaryOf(item))?.taken);
    return shots
        .map((items) => ({
            items,
            parent: items[0].parent,
            stem: stemOf(items[0]),
            taken: items.map((item) => read.get(item)).find((taken) => taken !== undefined),
        }))
        .sort((one, other) => collator.compare(one.stem, other.stem));
}

/** What a person sees in a folder, but not what is in those below. A Mac leaves hidden files there, named as the photos. */
const filesIn = async (folder: Item): Promise<Item[]> =>
    (await folder.list()).filter(({ isFolder, isHidden }) => !isFolder && !isHidden);

/** Puts "IMG_9" before "IMG_10". */
export const collator = new Intl.Collator(undefined, { numeric: true });

/** The name without its end. Some programs put theirs behind the end of the photo: `IMG_1.CR2.xmp`. */
const stemOf = ({ stem }: Item): string => stem.replace(PHOTOS, "");

/** Those of the shots with a time, in its order. When it `isLenient`, the name of the file will do, or its date. */
export function datedOf(shots: readonly Shot[], isLenient: boolean): Dated[] {
    return shots
        .flatMap((shot): Dated[] => {
            if (shot.taken !== undefined) return [{ ...shot, time: shot.taken, by: "photo" }];
            if (!isLenient) return [];
            const inName = timeInName(shot.stem);
            if (inName !== undefined) return [{ ...shot, time: inName, by: "name" }];
            // What a program notes beside a photo is written later.
            const first = Math.min(...shot.items.map(({ modified }) => modified.getTime()));
            return [{ ...shot, time: clockTimeOf(new Date(first)), by: "file" }];
        })
        .sort((one, other) => one.time - other.time);
}

/** The time that a name says, or the beginning of its day. */
function timeInName(name: string): ClockTime | undefined {
    const [, day, time] = IN_NAME.exec(name) ?? [];
    const digits = (text = "") => text.replace(/\D/g, "");
    return clockTimeIn(`${digits(day)} ${digits(time)}`) ?? clockTimeIn(digits(day));
}

/** Asks whether the photos that don't say it are to have another date. It is nothing when all say it. */
export function lenientSwitch(
    shots: readonly Shot[],
    isLenient: boolean,
    change: (isLenient: boolean) => void,
): Block[] {
    const n = shots.filter(({ taken }) => taken === undefined).length;
    if (!n) return [];
    return [
        ui.note(say("{n} photos don't say when they were taken", { n })),
        ui.switch(say("Use another date for them"), isLenient, {
            id: "lenient",
            hint: say("The one in their name, or else the date of the file"),
            change,
        }),
    ];
}

/** How the files of the `shots` are called in a table: after the folders that aren't the same for all of them. */
export function shownAmong(shots: readonly Shot[]): (item: Item) => Value {
    const [first, ...others] = shots.map(({ items }) => items[0].path.split("\\").slice(0, -1));
    const differs = first.findIndex((name, at) => others.some((other) => other[at] !== name));
    const shared = differs < 0 ? first.length : differs;
    return ({ path }) => ({ file: path.split("\\").slice(shared).join("\\") });
}

/** What says the time of a shot, in words. */
export const sourceText = ({ by }: Dated): string =>
    ({ photo: say("Photo"), name: say("Name of the file"), file: say("Date of the file") })[by];
