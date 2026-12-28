// What comes to the tab "Stickers" from files: a picture is on the pad in cells, and a drawing is a sticker as it is.

import { type Block, files, type Item, ui } from "glint";
import { padFrom } from "../../making/pixels.ts";
import { say } from "../../words.ts";
import { PICTURES } from "../of-picture.ts";
import { bring, DRAWINGS, shapesOf } from "../svg.ts";
import type { Work } from "../work.ts";
import type { Desk } from "./desk.ts";
import { newDrawing, newName, stuckOn } from "./uses.ts";

/** What the names of pictures end in that aren't drawings. */
const PHOTOS = PICTURES.filter((type) => !DRAWINGS.includes(type));

/** How many pixels a picture has to a side when it is put into cells, and how many cells it has at least. */
const [LARGE, CELLS] = [256, 24];

async function toPad(desk: Desk, item: Item): Promise<void> {
    const pad = padFrom(await item.picture().fit(LARGE).pixels(), Math.max(CELLS, desk.board.pad.size));
    if (!pad) throw new Error(say("There is nothing to see in it"));
    await desk.begins(newDrawing("picture", pad));
}

async function toWindow(work: Work, items: readonly Item[]): Promise<void> {
    const all = await Promise.all(items.map(shapesOf));
    await bring(work, say("Sticker"), (theme) =>
        all.reduce((theme, shapes) => stuckOn(theme, newName("file"), shapes), theme),
    );
}

/** Has the page take files: a picture for the pad, and drawings to stick on. */
export const takesDrawings = (work: Work, desk: Desk): Block[] => [
    ui.dropped(say("Stick it on"), (items) => toWindow(work, items), { types: DRAWINGS }),
    ui.dropped(say("Draw it in cells"), ([item]) => toPad(desk, item), { types: PHOTOS }),
];

/** Asks for a picture to have on the pad, or for a drawing to stick on. */
export async function pickDrawing(work: Work, desk: Desk): Promise<void> {
    const item = await files.pick(say("A picture"), PICTURES);
    if (item) await (DRAWINGS.includes(item.type) ? toWindow(work, [item]) : toPad(desk, item));
}
