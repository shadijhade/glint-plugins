// "Arrange pages…": all pages of the chosen files as tiles, to be moved, turned, taken out and saved as a new file.

import { ui, type Call, type Picture, type View } from "glint";
import { allOf, documentOf } from "../pdf/document.ts";
import type { Pdf } from "../pdf/file.ts";
import type { Placed } from "../pdf/pages.ts";
import { say } from "../words.ts";
import { nameFor, nameOfAll, openAll, plainName, writeDraft } from "./files.ts";
import { rangesOf } from "./ranges.ts";

/** How large the pages are in the tiles, and one by itself, in pixels. */
const [TILE, LARGE] = [300, 1600];

/** The longest list of pages in the name of a file. */
const MOST_IN_NAME = 24;

export async function arrange({ items, progress, notify }: Call): Promise<View> {
    const { pdfs, notes } = await openAll(items, progress);
    let pages = pdfs.flatMap(allOf);
    let ticked: Placed[] = [];
    let large: Placed | undefined;
    let name = "";
    const before: { pages: Placed[]; ticked: Placed[] }[] = [];

    function change(newPages: Placed[], newTicked: Placed[]) {
        before.push({ pages, ticked });
        [pages, ticked] = [newPages, newTicked];
    }

    // What these get is what Glint shows as ticked at that moment, which can be nothing, or the page of a menu.
    function turn(chosen: readonly Placed[], degrees: number) {
        if (!chosen.length) return;
        const turned = new Map(
            chosen.map((placed) => [placed, { ...placed, turn: (placed.turn + degrees + 360) % 360 }]),
        );
        const asNow = (placed: Placed) => turned.get(placed) ?? placed;
        change(pages.map(asNow), ticked.map(asNow));
    }

    function takeOut(chosen: readonly Placed[]) {
        if (!chosen.length) return;
        const out = new Set(chosen);
        const isLeft = (placed: Placed) => !out.has(placed);
        change(pages.filter(isLeft), ticked.filter(isLeft));
    }

    /** What the menu of a page is for: all that are ticked when it is one of them, or else that page alone. */
    const theseWith = (placed: Placed) => (ticked.includes(placed) ? ticked : [placed]);

    function takeBack() {
        const last = before.pop();
        if (last) ({ pages, ticked } = last);
    }

    async function saveOnly(chosen: readonly Placed[]) {
        const isChosen = new Set(chosen);
        // In the order in which they stand, and not in which they were ticked.
        await save(pages.filter((placed) => isChosen.has(placed)));
    }

    async function save(placed: readonly Placed[]) {
        if (!placed.length) return;
        const place = items[0].beside(nameFor(name, suggestedName(pdfs, placed)));
        const sources = pdfs.map(({ item }) => item);
        const pause = () => progress(say("Writing “{name}”", { name: place.name }));
        const saved = await writeDraft(await documentOf(placed), place, sources, pause);
        notify(say("“{name}” is written", { name: saved }));
    }

    return () => {
        if (large) {
            const { page } = large;
            return ui.page(
                say("Page {number} of “{name}”", { number: `${page.number}`, name: page.pdf.item }),
                ui.picture(pictureOf(large, LARGE)),
                ui.button(say("Back"), () => void (large = undefined), {
                    main: true,
                    icon: "arrow-left",
                    keys: "Escape",
                }),
            );
        }
        const off = !ticked.length;
        return ui.page(
            say("Arrange pages"),
            notes,
            ui.input(say("Name of the new file"), name, {
                placeholder: suggestedName(pdfs, pages),
                change: (typed) => void (name = typed),
            }),
            say("Drag the pages into the order you want. Tick some to turn them, take them out, or save only these."),
            ui.tiles(pages, {
                picture: (placed) => pictureOf(placed, TILE),
                title: ({ page }) => say("Page {number}", { number: `${page.number}` }),
                detail: ({ page }) => (pdfs.length > 1 ? page.pdf.item.stem : ""),
                pick: "many",
                picked: ticked,
                change: (picked) => void (ticked = picked),
                order: (ordered) => change(ordered, ticked),
                open: (placed) => void (large = placed),
                menu: [
                    { label: say("Turn left"), press: (placed) => turn(theseWith(placed), -90), icon: "rotate-ccw" },
                    { label: say("Turn right"), press: (placed) => turn(theseWith(placed), 90), icon: "rotate-cw" },
                    { label: say("Take out"), press: (placed) => takeOut(theseWith(placed)), icon: "trash" },
                ],
            }),
            ui.button(say("Turn left"), ({ picked }) => turn(picked, -90), { icon: "rotate-ccw", off }),
            ui.button(say("Turn right"), ({ picked }) => turn(picked, 90), { icon: "rotate-cw", off }),
            ui.button(say("Take out"), ({ picked }) => takeOut(picked), { icon: "trash", off }),
            ui.button(say("Take back"), takeBack, { icon: "undo-2", off: !before.length }),
            ui.button(say("Save only the ticked pages"), ({ picked }) => saveOnly(picked), { off }),
            ui.button(say("Save"), () => save(pages), { main: true, closes: true, icon: "save", off: !pages.length }),
        );
    };
}

function pictureOf({ page, turn }: Placed, size: number): Picture {
    const picture = page.pdf.item.picture({ page: page.number }).fit(size);
    return turn ? picture.turn(turn) : picture;
}

/** A name that says what became of the pages. */
function suggestedName(pdfs: readonly Pdf[], placed: readonly Placed[]): string {
    if (pdfs.length > 1) return nameOfAll(pdfs.map(({ item }) => item));
    const [{ item, pages }] = pdfs;
    const numbers = placed.map(({ page }) => page.number);
    const isPart = numbers.length < pages.length && numbers.every((number, at) => !at || numbers[at - 1] < number);
    const list = rangesOf(numbers);
    if (!isPart || list.length > MOST_IN_NAME) return plainName(say("{name} (arranged)", { name: item.stem }));
    return plainName(say("{name} (pages {list})", { name: item.stem, list, n: numbers.length }));
}
