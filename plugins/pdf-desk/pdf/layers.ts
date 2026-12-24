// The layers of a document, which readers can show and hide. A plan has them, and many a map.

import type { Pdf } from "./file.ts";
import { dictIn, dictWith, isRef, listIn, nameIn, RefMap, type Dict, type Value } from "./values.ts";

/** The lists that say how the layers are shown at first, and by whom they can be changed. */
const LISTS = ["Order", "ON", "AS", "RBGroups", "Locked"];

/** The layers of all `pdfs`. There is nothing when none has any. */
export async function joinedLayers(pdfs: Iterable<Pdf>): Promise<Dict | undefined> {
    const layers: Value[] = [];
    const hidden: Value[] = [];
    const lists = new Map<string, Value[]>(LISTS.map((key) => [key, []]));
    for (const pdf of pdfs) {
        const about = await dictIn(pdf.catalog, "OCProperties");
        const looks = await dictIn(about, "D");
        const own = await listIn(about, "OCGs");
        layers.push(...own);
        for (const [key, list] of lists) list.push(...(await listIn(looks, key)));
        // Where all are hidden from the beginning, the file has only a list of those that are shown.
        const isHidden = (await nameIn(looks, "BaseState")) === "OFF";
        hidden.push(...(isHidden ? without(own, await listIn(looks, "ON")) : await listIn(looks, "OFF")));
    }
    if (!layers.length) return undefined;
    return dictWith({ OCGs: layers, D: new Map([...lists, ["OFF", hidden]]) });
}

function without(all: Value[], some: Value[]): Value[] {
    const refs = new RefMap<true>();
    for (const value of some) if (isRef(value)) refs.set(value, true);
    return all.filter((value) => !isRef(value) || !refs.get(value));
}
