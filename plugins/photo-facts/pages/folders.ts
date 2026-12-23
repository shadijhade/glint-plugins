// Sort into folders: photos go into folders for the years, months or days in which they were taken.

import { ui, type Call, type Item, type View } from "glint";
import { clockTimeOf, isoText, type ClockTime } from "../photo/when.ts";
import { say } from "../words.ts";
import { collator, datedOf, lenientSwitch, shotsIn, shownAmong, sourceText, type Dated } from "./dated.ts";
import { doneOf, failuresTable, noPhotos, type Failures } from "./files.ts";

/** The folders for a time, by their paths below the one that the photo is in now. */
const PATTERNS = {
    yearAndMonth: (year: string, month: string) => `${year}\\${month}`,
    yearAndFullMonth: (year: string, month: string) => `${year}\\${year}-${month}`,
    yearAndDay: (year: string, month: string, day: string) => `${year}\\${year}-${month}-${day}`,
    month: (year: string, month: string) => `${year}-${month}`,
    day: (year: string, month: string, day: string) => `${year}-${month}-${day}`,
};

type Pattern = keyof typeof PATTERNS;

/** A file, and the folder that it goes into. */
interface Moved {
    readonly move: Item;
    readonly folder: string;
    readonly shot: Dated;
}

export async function folders({ items, progress, notify, close }: Call): Promise<View> {
    const failures: Failures = new Map();
    const shots = await shotsIn(items, progress, failures);
    if (!shots.length) throw noPhotos(items);
    const shown = shownAmong(shots);
    let pattern: Pattern = "yearAndMonth";
    let isLenient = false;

    async function move(files: readonly Moved[]) {
        const steps = files.map(({ move, folder }) => ({ move, to: move.beside(folder).path }));
        const n = await doneOf(steps, (n) => say("Sort {n} files into folders", { n }));
        if (!n) return;
        notify(say("{n} files are moved", { n }));
        close();
    }

    return () => {
        const dated = datedOf(shots, isLenient);
        const files = dated
            .flatMap((shot) => movesOf(shot, pattern))
            .sort((one, other) => collator.compare(one.folder, other.folder));
        const n = files.length;
        return ui.page(
            say("Sort into folders"),
            ui.choice(say("Folders"), pattern, choicesFor(dated[0]?.time ?? clockTimeOf(new Date())), {
                id: "pattern",
                change: (chosen) => void (pattern = chosen),
            }),
            lenientSwitch(shots, isLenient, (chosen) => void (isLenient = chosen)),
            failuresTable(failures),
            ui.table<Moved>(
                [
                    { title: say("File"), value: ({ move }) => shown(move) },
                    { title: say("Taken"), value: ({ shot }) => isoText(shot.time) },
                    ...(isLenient ? [{ title: say("Time from"), value: ({ shot }: Moved) => sourceText(shot) }] : []),
                ],
                files,
                { group: ({ folder }) => folder },
            ),
            !n && dated.length > 0 && ui.note(say("All of them are in these folders already"), "good"),
            ui.button(say("Move {n} files", { n }), () => move(files), { main: true, off: !n }),
        );
    };
}

/** The patterns, each as the folder for one of the photos. */
const choicesFor = (time: ClockTime): { value: Pattern; label: string }[] =>
    (["yearAndMonth", "yearAndFullMonth", "yearAndDay", "month", "day"] as const).map((value) => ({
        value,
        label: folderFor(value, time),
    }));

function folderFor(pattern: Pattern, time: ClockTime): string {
    const [year, month, day] = isoText(time).split(/\D/);
    return PATTERNS[pattern](year, month, day);
}

/** Moves for all files of a shot, or none when they are in the right folder. */
function movesOf(shot: Dated, pattern: Pattern): Moved[] {
    const steps = folderFor(pattern, shot.time).split("\\");
    // Those in "2026" already only have to go into "05" there.
    const last = steps.findLastIndex((_, at) => shot.parent.endsWith(`\\${steps.slice(0, at + 1).join("\\")}`));
    const folder = steps.slice(last + 1).join("\\");
    return folder ? shot.items.map((move) => ({ move, folder, shot })) : [];
}
