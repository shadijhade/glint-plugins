// "Make smaller…": shows what takes the room, makes smaller PDFs as the person wishes, and says how much that saves.

import { pictureOf, ui, type Call, type Content, type Seen, type View } from "glint";
import { gathered } from "../pdf/bytes.ts";
import { allOf, documentOf } from "../pdf/document.ts";
import type { Draft } from "../pdf/draft.ts";
import type { Pdf } from "../pdf/file.ts";
import { roomIn, type Room } from "../pdf/room.ts";
import { writtenSize } from "../pdf/write.ts";
import { plainIn, type Wishes } from "../picture/smaller.ts";
import { say } from "../words.ts";
import { openAll, plainName, writeDraft, type Progress } from "./files.ts";
import { shrink, type Change } from "./shrink.ts";

/** A smaller PDF that isn't written yet. */
interface Smaller {
    readonly pdf: Pdf;
    readonly draft: Draft;
    readonly size: number;
    /** How a picture of it was, and how it is now. */
    readonly look?: readonly [before: Seen, after: Seen];
}

/** What stands for pictures that keep all their pixels, and for those that stay as they are. */
const [ALL_PIXELS, UNTOUCHED] = [0, -1];

/** The part of its bytes that a file may have left at most. For a few of them less, nobody wants another file. */
const WORTH_WRITING = 0.99;

/** How large the pictures are that show the difference, in pixels. */
const LOOK = 1600;

export async function smaller({ items, progress, notify }: Call): Promise<View> {
    const { pdfs, notes } = await openAll(items, progress);
    const room = await roomInAll(pdfs, progress);
    let density = 150;
    let quality = 75;
    let made: Smaller[] | undefined;

    async function make() {
        const wishes = { density: density === ALL_PIXELS ? Infinity : density, quality };
        const all: Smaller[] = [];
        for (const pdf of pdfs) all.push(await smallerOf(pdf, density === UNTOUCHED ? undefined : wishes, progress));
        made = all;
    }

    async function save(worthIt: readonly Smaller[]) {
        let last = "";
        for (const { pdf, draft } of worthIt) {
            const name = `${plainName(say("{name} (smaller)", { name: pdf.item.stem }))}.pdf`;
            const pause = () => progress(say("Writing “{name}”", { name }));
            last = (await writeDraft(draft, pdf.item.beside(name), [pdf.item], pause)).name;
        }
        const isOne = worthIt.length === 1;
        notify(
            isOne ? say("“{name}” is written", { name: last }) : say("{n} files are written", { n: worthIt.length }),
        );
    }

    const settings = () =>
        ui.page(
            say("Make smaller"),
            notes,
            ui.bars(room),
            ui.choice(say("Pictures"), density, densities(), { change: (to) => void (density = to) }),
            ui.slider(say("Quality of the pictures"), quality, {
                min: 30,
                max: 95,
                step: 5,
                unit: "%",
                off: density === UNTOUCHED,
                change: (to) => void (quality = to),
            }),
            ui.button(say("Show how small"), make, { main: true }),
        );

    const results = (all: readonly Smaller[]) => {
        const worthIt = all.filter(({ pdf, size }) => size < pdf.item.size * WORTH_WRITING);
        const look = worthIt.find((one) => one.look)?.look;
        return ui.page(
            say("Make smaller"),
            all.length === 1 ? barsOf(all[0]) : tableOf(all),
            all.length > worthIt.length && ui.note(say("A file that gets hardly any smaller this way isn't written")),
            look && [say("How the largest picture was, and how it will be:"), ui.compare(...look)],
            ui.button(say("Back"), () => void (made = undefined), { icon: "arrow-left", keys: "Escape" }),
            ui.button(say("Save"), () => save(worthIt), {
                main: true,
                closes: true,
                icon: "save",
                off: !worthIt.length,
            }),
        );
    };

    return () => (made ? results(made) : settings());
}

const densities = () => [
    { value: 300, label: say("300 dpi, to print") },
    { value: 150, label: say("150 dpi, for the screen") },
    { value: 96, label: say("96 dpi, as small as can be") },
    { value: ALL_PIXELS, label: say("With all pixels they have") },
    { value: UNTOUCHED, label: say("Leave them as they are") },
];

/** What takes the room in all files together. */
async function roomInAll(pdfs: readonly Pdf[], progress: Progress): Promise<[name: string, value: { size: number }][]> {
    const rooms: Room[] = [];
    for (const [done, pdf] of pdfs.entries()) {
        await progress(done, pdfs.length, pdf.item.name);
        rooms.push(await roomIn(await documentOf(allOf(pdf))));
    }
    const sum = (size: (room: Room) => number) => rooms.reduce((all, room) => all + size(room), 0);
    const [pictures, fonts, content] = [
        sum((room) => room.pictures),
        sum((room) => room.fonts),
        sum((room) => room.content),
    ];
    const all = pdfs.reduce((size, { item }) => size + item.size, 0);
    return [
        [say("Pictures"), { size: pictures }],
        [say("Fonts"), { size: fonts }],
        [say("Text and drawings"), { size: content }],
        [say("Everything else"), { size: Math.max(0, all - pictures - fonts - content) }],
    ];
}

async function smallerOf(pdf: Pdf, wishes: Wishes | undefined, progress: Progress): Promise<Smaller> {
    const placed = allOf(pdf);
    const draft = await documentOf(placed);
    const refs = placed.map(({ page }) => page.ref);
    const change = await shrink(draft, refs, wishes, (done, of) => progress(done, of, pdf.item.name));
    return { pdf, draft, size: await writtenSize(draft), look: change && (await lookOf(change)) };
}

/** A small copy of a picture before and after. The picture itself can have more pixels than should be kept for this. */
async function lookOf({ before, after }: Change): Promise<Smaller["look"]> {
    const plain = await plainIn(before);
    if (!plain) return undefined;
    const small = await plain.picture.fit(LOOK).encode("jpeg", { quality: 95 });
    return [small, pictureOf(await gathered(after.parts())).fit(LOOK)];
}

const barsOf = ({ pdf, size }: Smaller): Content =>
    ui.bars([
        [say("Before"), { size: pdf.item.size }],
        [say("After"), { size }],
    ]);

const tableOf = (all: readonly Smaller[]): Content =>
    ui.table<Smaller>(
        [
            { title: say("File"), value: ({ pdf }) => pdf.item },
            { title: say("Before"), value: ({ pdf }) => ({ size: pdf.item.size }) },
            { title: say("After"), value: ({ size }) => ({ size }) },
        ],
        all,
    );
