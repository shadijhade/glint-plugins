// Photo facts: all that one photo says of itself, or the main facts of several in a table.

import { format, ui, type Block, type Call, type Item, type Page, type View } from "glint";
import { answersOf } from "../photo/answers.ts";
import { photoIn, type Photo } from "../photo/photo.ts";
import { coordinates, mapOf, placeOf, type Place } from "../photo/place.ts";
import { hasText } from "../photo/source.ts";
import { summaryOf, type Summary } from "../photo/summary.ts";
import { dateOf } from "../photo/when.ts";
import { say, sizeText } from "../words.ts";
import { failuresTable, goThrough, noPhotos, strangeNote, type Failures } from "./files.ts";
import { groupsOf, valueText, type Group, type Kind } from "./groups.ts";

/** A photo that is looked at. */
interface Opened {
    readonly item: Item;
    readonly groups: readonly Group[];
    readonly place?: Place;
    /** What is behind the picture. It is empty when there is nothing. */
    readonly behind: string;
}

/** The groups that stand beside the picture. All others are below it. */
const BESIDE: readonly Kind[] = ["when", "where", "camera"];

/** The longest side of the picture on the page. */
const PICTURE = 640;

/** The box that a video begins with, and what most of them say there of their kind. */
const VIDEO = /ftyp(?:mp4|iso|qt|avc|M4V|3g|MSNV)/;

export async function facts({ items, progress, copy }: Call): Promise<View> {
    if (items.length === 1) return onePage(await open(items[0]), copy);
    const failures: Failures = new Map();
    const summaries = await goThrough(items, progress, failures, summaryOf);
    const photos = Array.from(summaries).flatMap(([item, summary]) => (summary ? [{ item, ...summary }] : []));
    if (!photos.length && !failures.size) throw noPhotos(items);

    let opened: Opened | undefined;
    const back = ui.button(say("Back to all photos"), () => void (opened = undefined), {
        icon: "arrow-left",
        keys: "Escape",
    });
    const choose = async ({ item }: Listed) => void (opened = await open(item));
    return () =>
        opened
            ? onePage(opened, copy, back)
            : allPage(photos, items.length - photos.length - failures.size, failures, choose);
}

/** A row of the table. */
interface Listed extends Summary {
    readonly item: Item;
}

async function open(item: Item): Promise<Opened> {
    const photo = await photoIn(item);
    if (!photo) throw noPhotos([item]);
    const answers = await answersOf(photo);
    const place = await placeOf(photo, answers.properties);
    return { item, groups: await groupsOf(photo, answers), place, behind: await behindText(photo) };
}

async function behindText(photo: Photo): Promise<string> {
    const rest = await photo.behind?.();
    if (!rest?.size) return "";
    const size = format.size(rest.size);
    return (await hasText(rest, VIDEO))
        ? say("Behind the picture there is a video ({size})", { size })
        : say("Behind the picture there is something else ({size})", { size });
}

function onePage({ item, groups, place, behind }: Opened, copy: Call["copy"], back?: Block): Page {
    const blocksOf = (some: readonly Group[]) =>
        some.map(({ kind, title, facts }) => [
            ui.text(`#### ${title}`),
            ui.facts(facts),
            kind === "where" && place && ui.text(`[${say("Show it on OpenStreetMap")}](${mapOf(place)})`),
        ]);
    const isBeside = ({ kind }: Group) => BESIDE.includes(kind);
    return ui.page(
        item.name,
        ui.columns(ui.picture(item.picture().fit(PICTURE, PICTURE), item.name), blocksOf(groups.filter(isBeside))),
        !groups.some(({ kind }) => kind !== "picture") && ui.note(say("It says nothing but how its picture is stored")),
        blocksOf(groups.filter((group) => !isBeside(group))),
        behind && ui.note(behind),
        back,
        place && ui.button(say("Copy the coordinates"), () => copy(coordinates(place, 6)), { icon: "map-pin" }),
        ui.button(say("Copy all as text"), () => copy(textOf(groups)), { icon: "copy" }),
    );
}

/** The facts as they are pasted into a letter or a list. */
function textOf(groups: readonly Group[]): string {
    const parts = groups.map(({ title, facts }) => [
        title,
        ...facts.map(([name, value]) => `${name}: ${valueText(value)}`),
    ]);
    return parts.map((lines) => lines.join("\n")).join("\n\n");
}

function allPage(
    photos: readonly Listed[],
    strange: number,
    failures: Failures,
    choose: (photo: Listed) => Promise<void>,
): Page {
    return ui.page(
        say("Photo facts"),
        ui.text(say("Double-click a photo to see all that it says.")),
        ui.table(
            [
                { title: say("Name"), value: "item" },
                {
                    title: say("Taken"),
                    kind: "date",
                    value: ({ taken }) => (taken === undefined ? null : dateOf(taken)),
                },
                { title: say("Camera"), value: "camera" },
                { title: say("Lens"), value: "lens" },
                { title: say("Exposure"), value: "exposure" },
                { title: say("Pixels"), value: ({ size }) => size && sizeText(size) },
                { title: say("Place"), value: ({ place }) => place && coordinates(place, 4) },
            ],
            photos,
            { open: choose },
        ),
        strangeNote(strange),
        failuresTable(failures),
    );
}
