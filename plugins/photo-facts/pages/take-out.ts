// Take out facts: photos say less then, or nothing at all, and the pictures in them stay as they are.

import { ui, type Block, type Call, type Content, type Item, type Page, type View } from "glint";
import { answersOf } from "../photo/answers.ts";
import { saysPlace, withoutAll, withoutPlace } from "../photo/changes.ts";
import { photoIn, unreadSize } from "../photo/photo.ts";
import { say } from "../words.ts";
import { failuresTable, goThrough, noPhotos, over, strangeNote, writeEdited, type Failures } from "./files.ts";
import { groupsOf, valueText, type Kind } from "./groups.ts";

/** What goes: the place alone, or everything. */
type Way = "place" | "all";

/** What there is to take out of a photo. */
interface Found {
    readonly item: Item;
    readonly saysPlace: boolean;
    readonly isRaw: boolean;
    /** Whether there is something behind the picture. */
    readonly hasMore: boolean;
    /** Whether there are parts in it that can't be read here. */
    readonly hasUnread: boolean;
    /** What it says of each kind, by its first fact. */
    readonly examples: ReadonlyMap<Kind, string>;
}

/** What a command has done, and with which files. */
interface Done {
    readonly areCopies: boolean;
    readonly files: readonly Item[];
}

export async function takeOut({ items, progress, open }: Call): Promise<View> {
    const failures: Failures = new Map();
    const looked = await goThrough(items, progress, failures, look);
    const photos = Array.from(looked.values()).filter((photo) => photo !== undefined);
    if (!photos.length && !failures.size) throw noPhotos(items);
    const canLoseAny = photos.some((photo) => canLose(photo, "place") || canLose(photo, "all"));
    if (!canLoseAny && !failures.size) throw new Error(say("There is nothing to take out"));
    const strange = items.length - photos.length - failures.size;

    let way: Way = photos.some((photo) => photo.saysPlace) ? "place" : "all";
    let done: Done | undefined;

    const losing = () => photos.filter((photo) => canLose(photo, way)).map(({ item }) => item);

    /** Writes the photos that have something to lose. What is written stays when the person stops this halfway. */
    async function write(areCopies: boolean) {
        // The person can have chosen the other way right before they pressed the button.
        const from = losing();
        const written = new Map<Item, Item>();
        failures.clear();
        try {
            await goThrough(from, progress, failures, async (item) => {
                const photo = await photoIn(item);
                const edits = photo && (await (way === "place" ? withoutPlace(photo) : withoutAll(photo)));
                if (!edits?.length) return;
                const to = areCopies ? item.beside(copyName(item, way)) : over(item);
                written.set(item, await writeEdited(item, edits, to));
            });
        } finally {
            const files = from.flatMap((item) => written.get(item) ?? []);
            if (files.length || failures.size) done = { areCopies, files };
        }
        done ??= { areCopies, files: [] };
    }

    return () => {
        if (done) return donePage(done, failures, open);
        const n = losing().length;
        return ui.page(
            say("Take out facts"),
            ui.choice(say("Take out"), way, waysOf(), { id: "way", change: (chosen) => void (way = chosen) }),
            factsTable(photos, way),
            notesOn(photos, way),
            !n && ui.note(say("There is nothing to take out")),
            strangeNote(strange),
            failuresTable(failures),
            ui.button(say("Save {n} copies", { n }), () => write(true), { main: true, off: !n }),
            ui.button(say("Change {n} files", { n }), () => write(false), { danger: true, off: !n }),
        );
    };
}

const waysOf = (): { value: Way; label: string }[] => [
    { value: "place", label: say("Only the place") },
    { value: "all", label: say("Everything but the picture") },
];

async function look(item: Item): Promise<Found | undefined> {
    const photo = await photoIn(item);
    if (!photo) return undefined;
    const groups = await groupsOf(photo, await answersOf(photo));
    const examples = groups.map(({ kind, facts: [[name, value]] }) => {
        return [kind, say("{name}: {value}", { name, value: valueText(value) })] as const;
    });
    return {
        item,
        saysPlace: await saysPlace(photo),
        isRaw: !photo.bare,
        hasMore: photo.behind !== undefined && (await photo.behind()).size > 0,
        hasUnread: unreadSize(photo) > 0,
        examples: new Map(examples),
    };
}

/** Whether there is something to take out of a photo. Of a raw file, all but the place is needed to develop it. */
function canLose({ saysPlace, isRaw, hasMore, examples }: Found, way: Way): boolean {
    if (way === "place") return saysPlace;
    return !isRaw && (hasMore || Array.from(examples.keys()).some((kind) => kind !== "picture"));
}

const copyName = ({ name, stem }: Item, way: Way): string =>
    `${stem} (${way === "place" ? say("no place") : say("no facts")})${name.slice(stem.length)}`;

/** What the photos say, by kinds, and what becomes of each. */
function factsTable(photos: readonly Found[], way: Way): Block {
    const kinds: [title: string, kind: Kind][] = [
        [say("Where it was taken"), "where"],
        [say("When it was taken"), "when"],
        [say("Titles, keywords, people, author"), "words"],
        [say("Camera, lens, numbers, programs"), "camera"],
        [say("Exposure and other settings"), "settings"],
        [say("Notes of the camera, earlier steps, a small picture"), "others"],
    ];
    const rows = kinds.map(([title, kind]) => {
        const examples = photos.flatMap(({ examples }) => examples.get(kind) ?? []);
        return { title, count: examples.length, example: examples[0], goes: way === "all" || kind === "where" };
    });
    const count = photos.filter(({ hasMore }) => hasMore).length;
    const behind = say("Behind the picture: a video, or its brightness for HDR");
    rows.push({ title: behind, count, example: "", goes: way === "all" });
    return ui.table(
        [
            { title: say("What photos say"), value: "title" },
            { title: say("Photos"), kind: "number", value: "count" },
            { title: say("For example"), value: "example" },
            {
                title: say("Then"),
                value: ({ goes }) => ({ chip: goes ? say("Goes") : say("Stays"), tone: goes ? "warn" : "good" }),
            },
        ],
        rows.filter(({ count }) => count),
    );
}

/** What else there is to know before that is done. */
function notesOn(photos: readonly Found[], way: Way): Content {
    const raws = photos.filter(({ isRaw }) => isRaw).length;
    if (way === "all") return raws > 0 && ui.note(say("{n} raw photos can only lose the place", { n: raws }));
    const unread = photos.filter(({ hasUnread }) => hasUnread).length;
    return [
        photos.some(({ hasMore }) => hasMore) &&
            ui.note(say("A video behind the picture can say the place too. It goes with everything"), "warn"),
        unread > 0 &&
            ui.note(say("{n} photos have parts that can't be read here. They go with everything", { n: unread })),
    ];
}

function donePage({ areCopies, files }: Done, failures: Failures, open: Call["open"]): Page {
    const n = files.length;
    return ui.page(
        say("Take out facts"),
        n > 0 &&
            ui.note(areCopies ? say("{n} copies are written", { n }) : say("{n} files are changed", { n }), "good"),
        n > 0 &&
            ui.table(
                [say("File")],
                files.map((file) => [file]),
                { open: ([file]) => open(file) },
            ),
        !n && !failures.size && ui.note(say("There is nothing to take out")),
        failuresTable(failures),
        ui.button(say("Close")),
    );
}
