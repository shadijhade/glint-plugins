// The files that lie beside a model which can't hold everything itself, and names for all of them that are free.

import { itemAt, type Item } from "glint";
import type { Texture } from "../model/model.ts";
import type { Picture } from "./pictures.ts";

/** The name `stem`, or that with a number behind it when there is a file already that has it and one of the `types`. */
export async function freeName(item: Item, stem: string, types: readonly string[]): Promise<string> {
    for (let number = 1; ; number += 1) {
        const name = number === 1 ? stem : `${stem} (${number})`;
        const taken = await Promise.all(types.map((type) => itemAt(item.beside(`${name}.${type}`))));
        if (!taken.some(Boolean)) return name;
    }
}

/** How much is kept of the name that a picture has in a model. A file can't have more than 255 letters in its name. */
const MOST_LETTERS = 80;

/** The pictures of a model that is called `stem`, by the names of their files. Those that are there already stay. */
export async function namesOf(
    pictures: Map<Texture, Picture>,
    item: Item,
    stem: string,
): Promise<Map<Texture, string>> {
    const names = new Map<Texture, string>();
    // Windows takes "Wood.png" and "wood.png" for the same file.
    const taken = new Set<string>();
    for (const [number, [texture, { type }]] of [...pictures].entries()) {
        const plain = texture.name.replace(/\.\w+$/, "").replaceAll(/[\s\\/:*?"<>|\p{Cc}]+/gu, "-");
        // Some programs give a picture the whole path that it has had, and the end of that says most.
        const own = Array.from(plain).slice(-MOST_LETTERS).join("") || number + 1;
        let name = texture.beside;
        for (let next = 1; name === undefined; next += 1) {
            const free = `${stem}-${own}${next > 1 ? `-${next}` : ""}.${type}`;
            if (!taken.has(free.toLowerCase()) && !(await itemAt(item.beside(free)))) name = free;
        }
        taken.add(name.toLowerCase());
        names.set(texture, name);
    }
    return names;
}

/** Writes the pictures beside `item` that aren't there yet. */
export async function writePictures(
    pictures: Map<Texture, Picture>,
    names: Map<Texture, string>,
    item: Item,
): Promise<void> {
    for (const [texture, { bytes }] of pictures) {
        const name = names.get(texture);
        if (name && !texture.beside) await item.beside(name).write(bytes);
    }
}
