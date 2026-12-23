// Name by date: photos get the time at which they were taken for a name.

import { ui, type Call, type Item, type View } from "glint";
import { clockTimeOf, isoText, type ClockTime } from "../photo/when.ts";
import { say } from "../words.ts";
import { datedOf, lenientSwitch, shotsIn, shownAmong, sourceText, type Dated, type Shot } from "./dated.ts";
import { doneOf, failuresTable, noPhotos, type Failures } from "./files.ts";

/** How a name is made of the time. */
type Pattern = "dots" | "dashes" | "digits" | "count";

/** What stands behind it. */
type Behind = "nothing" | "old" | "words";

/** A file, and what it will be called. */
interface Renamed {
    readonly rename: Item;
    readonly to: string;
    readonly shot: Dated;
}

const PATTERNS: readonly Pattern[] = ["dots", "dashes", "digits", "count"];

/** What the name of a file can't have. */
const FORBIDDEN = /[\\/:*?"<>|\0-\x1f]/g;

/** The longest name without its number and its type. With them, Windows takes up to 255 letters. */
const LONGEST = 200;

export async function names({ items, progress, notify, close }: Call): Promise<View> {
    const failures: Failures = new Map();
    const shots = await shotsIn(items, progress, failures);
    if (!shots.length) throw noPhotos(items);
    const shown = shownAmong(shots);
    let pattern: Pattern = "dots";
    let behind: Behind = "nothing";
    let words = "";
    let isLenient = false;

    /** The name of a shot that is number `count` of its day. */
    function nameOf({ stem, time }: Dated, count: number): string {
        let end = "";
        if (behind === "words") end = words.replace(FORBIDDEN, "");
        // A name that has the time already doesn't get it once more.
        if (behind === "old") end = PATTERNS.reduce((name, one) => name.replace(startOf(one, time, count), ""), stem);
        const name = `${startOf(pattern, time, count)} ${end.trim()}`.slice(0, LONGEST);
        // An emoji is two characters, and its first half alone is none.
        return name.replace(/[\ud800-\udbff]$/, "").trim();
    }

    async function rename(files: readonly Renamed[]) {
        const steps = files.map(({ rename, to }) => ({ rename, to }));
        const n = await doneOf(steps, (n) => say("Name {n} files by date", { n }));
        if (!n) return;
        notify(say("{n} files are renamed", { n }));
        close();
    }

    return () => {
        const dated = datedOf(shots, isLenient);
        const files = renamed(shots, dated, nameOf);
        const example = dated[0]?.time ?? clockTimeOf(new Date());
        const n = files.length;
        return ui.page(
            say("Name by date"),
            ui.choice(
                say("Name"),
                pattern,
                PATTERNS.map((value) => ({ value, label: startOf(value, example, 1) })),
                { id: "pattern", change: (chosen) => void (pattern = chosen) },
            ),
            ui.choice(say("Behind it"), behind, behindChoices(), {
                id: "behind",
                change: (chosen) => void (behind = chosen),
            }),
            behind === "words" &&
                ui.input(say("Words"), words, { id: "words", change: (typed) => void (words = typed) }),
            lenientSwitch(shots, isLenient, (chosen) => void (isLenient = chosen)),
            failuresTable(failures),
            ui.table<Renamed>(
                [
                    { title: say("Now"), value: ({ rename }) => shown(rename) },
                    { title: say("Then"), value: "to" },
                    ...(isLenient ? [{ title: say("Time from"), value: ({ shot }: Renamed) => sourceText(shot) }] : []),
                ],
                files,
            ),
            !n && dated.length > 0 && ui.note(say("All of them have these names already"), "good"),
            ui.button(say("Rename {n} files", { n }), () => rename(files), { main: true, off: !n }),
        );
    };
}

const behindChoices = (): { value: Behind; label: string }[] => [
    { value: "nothing", label: say("Nothing") },
    { value: "old", label: say("The old name") },
    { value: "words", label: say("Other words") },
];

/** The part of a name that comes from the time. `count` is how many photos of the day there are up to this one. */
function startOf(pattern: Pattern, time: ClockTime, count: number): string {
    const text = isoText(time);
    if (pattern === "dots") return text.replaceAll(":", ".");
    if (pattern === "dashes") return text.replace(" ", "_").replaceAll(":", "-");
    if (pattern === "digits") return text.replace(" ", "_").replace(/[-:]/g, "");
    return `${text.slice(0, 10)} ${String(count).padStart(3, "0")}`;
}

/** The files that get another name. A number follows a name that another shot in the folder has. */
function renamed(
    shots: readonly Shot[],
    dated: readonly Dated[],
    nameOf: (shot: Dated, count: number) => string,
): Renamed[] {
    const pathOf = (parent: string, stem: string) => `${parent}\\${stem}`.toLowerCase();
    // All are there until the last of them is renamed, so what they are called now is taken, too.
    const owners = new Map<string, Shot["items"]>(
        shots.map(({ parent, stem, items }) => [pathOf(parent, stem), items]),
    );
    const days = new Map<string, number>();
    return dated.flatMap((shot) => {
        const { items, parent, stem, time } = shot;
        const day = `${parent}\\${isoText(time).slice(0, 10)}`;
        const count = (days.get(day) ?? 0) + 1;
        days.set(day, count);
        const wanted = nameOf(shot, count);
        // One that got its number the last time keeps it.
        if (stem.replace(/ \(\d+\)$/, "") === wanted) return [];
        const isFree = (name: string) => (owners.get(pathOf(parent, name)) ?? items) === items;
        let name = wanted;
        for (let number = 2; !isFree(name); number += 1) name = `${wanted} (${number})`;
        owners.set(pathOf(parent, name), items);
        return items
            .map((rename) => ({ rename, to: name + rename.name.slice(stem.length), shot }))
            .filter(({ rename, to }) => rename.name !== to);
    });
}
