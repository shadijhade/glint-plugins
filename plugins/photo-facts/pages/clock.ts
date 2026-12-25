// Set the clock right: a camera whose clock was wrong has written wrong times into all of its photos.

import { ui, type Block, type Call, type Item, type Page, type View } from "glint";
import { withTaken } from "../photo/changes.ts";
import { photoIn } from "../photo/photo.ts";
import { summaryOf } from "../photo/summary.ts";
import { isoText, typedTimeIn, type ClockTime } from "../photo/when.ts";
import { say } from "../words.ts";
import { failuresTable, goThrough, over, writeEdited, type Failures } from "./files.ts";

interface Timed {
    readonly item: Item;
    readonly taken: ClockTime;
    readonly camera: string;
}

/** How much later a photo was taken than it says. Only days, hours and minutes have a field, which can be empty. */
interface Shift {
    readonly days: number | null;
    readonly hours: number | null;
    readonly minutes: number | null;
    readonly seconds: number;
}

const [DAY, HOUR, MINUTE, SECOND] = [24 * 60 * 60_000, 60 * 60_000, 60_000, 1000];

/** No field takes more. These are 270 years in days, and a time in a photo has only four digits for its year. */
const MOST = 99_999;

/** The longest side of the picture on the page. */
const PICTURE = 480;

export async function clock({ items, progress }: Call): Promise<View> {
    const failures: Failures = new Map();
    const read = await goThrough(items, progress, failures, timedOf);
    const all = Array.from(read.values()).filter((photo) => photo !== undefined);
    if (!all.length) {
        const [reason = say("None of them says when it was taken")] = failures.values();
        throw new Error(reason);
    }
    all.sort((one, other) => one.taken - other.taken);

    /** The photo whose right time the person knows, and what they have typed for it. */
    let known = all[0];
    let typed: string | undefined;
    let shift = shiftOf(0);
    /** The camera whose photos are changed. It is empty for all of them. */
    let camera = "";
    let changed: readonly Item[] | undefined;

    const meant = () => all.filter((photo) => !camera || photo.camera === camera);
    const isWrong = () => typed !== undefined && typedTimeIn(typed) === undefined;

    /** Changes the photos. Those that are done stay so when the person stops this halfway. */
    async function change() {
        // The person can have filled in something right before they pressed the button. The page doesn't show it yet.
        const [from, by] = [meant().map(({ item }) => item), lengthOf(shift)];
        if (!by || isWrong()) return;
        const written = new Map<Item, Item>();
        failures.clear();
        try {
            await goThrough(from, progress, failures, async (item) => {
                written.set(item, await setTaken(item, by));
            });
        } finally {
            if (written.size || failures.size) changed = from.flatMap((item) => written.get(item) ?? []);
        }
    }

    function type(text: string) {
        typed = text;
        const right = typedTimeIn(text);
        // Many cameras write parts of a second, too. Nobody sees or types them, and they stay as they are.
        if (right !== undefined) shift = shiftOf(right - Math.floor(known.taken / SECOND) * SECOND);
    }

    function choose(photo: Timed) {
        known = photo;
        typed = undefined;
    }

    const later = (unit: "days" | "hours" | "minutes", label: string, hint?: string) =>
        ui.number(label, shift[unit], {
            id: unit,
            min: -MOST,
            max: MOST,
            hint,
            change(number) {
                shift = { ...shift, [unit]: number };
                typed = undefined;
            },
        });

    return () => {
        if (changed) return donePage(changed, failures);
        const [photos, by] = [meant(), lengthOf(shift)];
        const says = isoText(known.taken);
        return ui.page(
            say("Set the clock right"),
            ui.text(say("Choose a photo whose right time you know, such as one of a clock, and type that time.")),
            ui.columns(ui.picture(known.item.picture().fit(PICTURE, PICTURE), known.item.name), [
                ui.input(say("Right time of “{name}”", { name: known.item }), typed ?? isoText(known.taken + by), {
                    id: "right",
                    hint: say("It says {time}", { time: says }),
                    change: type,
                }),
                isWrong() && ui.note(say("Type it like this: {time}", { time: says }), "warn"),
                later("days", say("Days later"), say("Less than 0 is earlier")),
                later("hours", say("Hours later")),
                later("minutes", say("Minutes later")),
                cameraChoice(all, camera, (chosen) => void (camera = chosen)),
            ]),
            photosTable(photos, by, known, choose),
            untimedNote(items.length - all.length - failures.size),
            failuresTable(failures),
            ui.button(say("Change {n} photos", { n: photos.length }), change, { main: true, off: !by || isWrong() }),
        );
    };
}

/** A photo with its time. There is none when it doesn't say one. */
async function timedOf(item: Item): Promise<Timed | undefined> {
    const { taken, camera = "" } = (await summaryOf(item)) ?? {};
    return taken === undefined ? undefined : { item, taken, camera };
}

/** Writes into the file of a photo that it was taken `by` milliseconds later than it says. */
async function setTaken(item: Item, by: number): Promise<Item> {
    const [photo, timed] = [await photoIn(item), await timedOf(item)];
    const edits = photo && timed ? await withTaken(photo, timed.taken, timed.taken + by) : [];
    if (!edits.length) throw new Error(say("Its time can't be changed"));
    return writeEdited(item, edits, over(item));
}

const lengthOf = ({ days, hours, minutes, seconds }: Shift): number =>
    (days ?? 0) * DAY + (hours ?? 0) * HOUR + (minutes ?? 0) * MINUTE + seconds * SECOND;

/** A time as days, hours and so on. All of them are less than 0 when it is. */
function shiftOf(time: number): Shift {
    // A little less than nothing is -0, which a field would show.
    const whole = (number: number) => Math.trunc(number) || 0;
    return {
        days: whole(time / DAY),
        hours: whole((time % DAY) / HOUR),
        minutes: whole((time % HOUR) / MINUTE),
        seconds: whole((time % MINUTE) / SECOND),
    };
}

/** Lets the person choose one of the cameras, where there are several. */
function cameraChoice(photos: readonly Timed[], camera: string, change: (camera: string) => void): Block | undefined {
    const cameras = Array.from(new Set(photos.map(({ camera }) => camera))).filter(Boolean);
    if (cameras.length < 2) return undefined;
    const all = { value: "", label: say("All cameras") };
    return ui.choice(say("Photos of"), camera, [all, ...cameras.map((value) => ({ value, label: value }))], {
        id: "camera",
        change,
    });
}

const photosTable = (photos: readonly Timed[], by: number, known: Timed, choose: (photo: Timed) => void): Block =>
    ui.table(
        [
            { title: say("Photo"), value: "item" },
            { title: say("Says now"), value: ({ taken }) => isoText(taken) },
            { title: say("Will say"), value: ({ taken }) => isoText(taken + by) },
            { title: say("Camera"), value: "camera" },
        ],
        photos,
        { pick: "one", picked: [known], change: ([photo]) => photo && choose(photo) },
    );

const untimedNote = (n: number): Block | false =>
    n > 0 && ui.note(say("{n} files don't say when they were taken, and stay as they are", { n }));

/** Names the photos, as those that are changed a second time would be wrong again. */
const donePage = (changed: readonly Item[], failures: Failures): Page =>
    ui.page(
        say("Set the clock right"),
        changed.length > 0 && [
            ui.note(say("{n} photos are changed", { n: changed.length }), "good"),
            ui.table(
                [say("Photo")],
                changed.map((item) => [item]),
            ),
        ],
        failuresTable(failures),
        ui.button(say("Close")),
    );
