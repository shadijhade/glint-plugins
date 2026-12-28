// Drawings from files, as a look can have them.

import { type Item, looks } from "glint";
import { MOST_BYTES, MOST_IN_ALL } from "../making/agent/drawing.ts";
import { plain, styleOf, type Theme, withStyle } from "../making/theme.ts";
import { say } from "../words.ts";
import type { Work } from "./work.ts";

/** What the names of such files end in. */
export const DRAWINGS: readonly string[] = ["svg"];

/** The drawing in a file as a theme can have it: Glint takes nothing of it but its shapes. */
export async function shapesOf(item: Item): Promise<string> {
    const refused = (why: string): Error => new Error(`${item.name}: ${why}`);
    if (item.size > MOST_BYTES) throw refused(say("Drawings of 64 KB at the most"));
    const drawings = { drawing: await item.text() };
    // Glint reads no theme without a name.
    const read = await looks.read(JSON.stringify(withStyle(plain("drawing"), { drawings })));
    const shapes: string | undefined = styleOf(read).drawings?.drawing;
    if (!shapes) throw refused(say("There can be nothing in it but shapes, so no texts, pictures or patterns"));
    return shapes;
}

/** How large the drawings of `theme` are together. */
const sizeOf = (theme: Theme): number => Object.values<string>(styleOf(theme).drawings ?? {}).join("").length;

/** Has `make` put drawings from files on the look, unless a theme's file would have no room for all that it has then. */
export async function bring(work: Work, label: string, make: (theme: Theme) => Theme): Promise<void> {
    const size = sizeOf(make(work.theme));
    if (size > MOST_IN_ALL && size > sizeOf(work.theme)) throw new Error(say("There is no room for more drawings"));
    await work.change(label, make);
}
