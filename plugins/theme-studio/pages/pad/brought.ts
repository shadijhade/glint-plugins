// What comes to the tab "Stickers" from files: a picture is on the pad in cells, and a drawing is a sticker as it is.

import { type Block, files, type Item, looks, ui } from "glint";
import { padFrom } from "../../making/pixels.ts";
import { plain, styleOf, withStyle } from "../../making/theme.ts";
import { say } from "../../words.ts";
import { PICTURES } from "../of-picture.ts";
import type { Work } from "../work.ts";
import type { Desk } from "./desk.ts";
import { newDrawing, newName, stuckOn } from "./uses.ts";

/** What the names of drawings end in, and those of all other pictures. */
const DRAWINGS = ["svg"];
const PHOTOS = PICTURES.filter((type) => !DRAWINGS.includes(type));

/** How many pixels a picture has to a side when it is put into cells, and how many cells it has at least. */
const [LARGE, CELLS] = [256, 24];

async function toPad(desk: Desk, item: Item): Promise<void> {
    const pad = padFrom(await item.picture().fit(LARGE).pixels(), Math.max(CELLS, desk.board.pad.size));
    if (!pad) throw new Error(say("There is nothing to see in it"));
    await desk.begins(newDrawing("picture", pad));
}

/** How large a drawing can be that Glint takes. */
const MOST_BYTES = 64 * 1024;

/** The drawing in a file as a theme can have it: Glint takes nothing of it but its shapes. */
async function shapesOf(item: Item): Promise<string> {
    if (item.size > MOST_BYTES) throw new Error(`${item.name}: ${say("Drawings of 64 KB at the most")}`);
    const drawings = { drawing: await item.text() };
    // Glint reads no theme without a name.
    const read = await looks.read(JSON.stringify(withStyle(plain("drawing"), { drawings })));
    const shapes: string | undefined = styleOf(read).drawings?.drawing;
    if (!shapes) throw new Error(`${item.name}: ${say("There are no shapes in it that Glint can draw")}`);
    return shapes;
}

async function toWindow(work: Work, items: readonly Item[]): Promise<void> {
    const all = await Promise.all(items.map(shapesOf));
    await work.change(say("Sticker"), (theme) =>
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
