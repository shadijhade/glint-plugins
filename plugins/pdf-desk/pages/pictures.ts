// "Pictures to PDF…": a PDF with one picture on each page.

import { ui, type Call, type Item, type View } from "glint";
import { Draft } from "../pdf/draft.ts";
import { dictWith, nameOf, type Ref } from "../pdf/values.ts";
import { embed } from "../picture/embed.ts";
import { addPage, POINTS_IN_MM, type Paper } from "../picture/paper.ts";
import { say } from "../words.ts";
import { nameFor, nameOfAll, writeDraft, type Progress } from "./files.ts";

/** The widest margin, in millimeters. */
const MOST_MARGIN = 50;

export function pictures({ items, progress, notify }: Call): View {
    let ordered = [...items];
    let ticked: Item[] = [];
    let name = "";
    let paper: Paper = "picture";
    let margin = 0;

    function takeOut(chosen: readonly Item[]) {
        const isLeft = (item: Item) => !chosen.includes(item);
        [ordered, ticked] = [ordered.filter(isLeft), ticked.filter(isLeft)];
    }

    async function make() {
        const place = items[0].beside(nameFor(name, nameOfAll(ordered)));
        const draft = await documentOfPictures(ordered, paper, margin * POINTS_IN_MM, progress);
        const pause = () => progress(say("Writing “{name}”", { name: place.name }));
        const saved = await writeDraft(draft, place, ordered, pause);
        notify(say("“{name}” is written", { name: saved }));
    }

    return () =>
        ui.page(
            say("Pictures to PDF"),
            ui.input(say("Name of the new file"), name, {
                placeholder: nameOfAll(ordered),
                change: (typed) => void (name = typed),
            }),
            ui.columns(
                ui.choice(
                    say("Size of the pages"),
                    paper,
                    [
                        { value: "picture", label: say("As the picture") },
                        { value: "a4", label: "A4" },
                        { value: "letter", label: "Letter" },
                    ],
                    { change: (to) => void (paper = to) },
                ),
                ui.number(say("Margin"), margin, {
                    unit: say("mm"),
                    min: 0,
                    max: MOST_MARGIN,
                    change: (to) => void (margin = to ?? 0),
                }),
            ),
            say("Drag the pictures into the order you want."),
            ui.tiles(ordered, {
                picture: (item) => item.picture().fit(300),
                title: (item) => item.name,
                pick: "many",
                picked: ticked,
                change: (picked) => void (ticked = picked),
                order: (moved) => void (ordered = moved),
                menu: [
                    {
                        label: say("Take out"),
                        press: (item) => takeOut(ticked.includes(item) ? ticked : [item]),
                        icon: "trash",
                    },
                ],
            }),
            ui.button(say("Take out"), ({ picked }) => takeOut(picked), { icon: "trash", off: !ticked.length }),
            ui.button(say("Make the PDF"), make, { main: true, closes: true, off: !ordered.length }),
        );
}

async function documentOfPictures(
    items: readonly Item[],
    paper: Paper,
    margin: number,
    progress: Progress,
): Promise<Draft> {
    const draft = new Draft();
    const tree = draft.add();
    const pages: Ref[] = [];
    for (const [done, item] of items.entries()) {
        await progress(done, items.length, item.name);
        pages.push(addPage(draft, await embed(item, draft), paper, margin, tree));
    }
    draft.set(tree, dictWith({ Type: nameOf("Pages"), Kids: pages, Count: pages.length }));
    draft.trailer.set("Root", draft.add(dictWith({ Type: nameOf("Catalog"), Pages: tree })));
    return draft;
}
