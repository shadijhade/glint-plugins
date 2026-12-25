// The pages of a PDF. They hang on a tree, and what a branch says of paper and turning is meant for all pages below it.

import type { Pdf } from "./file.ts";
import { dictIn, dictOf, isRef, listIn, nameIn, numberIn, type Dict, type Ref, type Value } from "./values.ts";

export interface Page {
    readonly pdf: Pdf;
    /** Which one of the file's pages it is, from 1 on. */
    readonly number: number;
    readonly ref: Ref;
    /** What the branches above it say. It counts where the page says nothing itself. */
    readonly inherited: Dict;
}

/** A page in a new document, and how far it is turned to the right there, in degrees. */
export interface Placed {
    readonly page: Page;
    readonly turn: number;
}

const INHERITED = ["Resources", "MediaBox", "CropBox", "Rotate"];

/** Finds the pages. `areLoose` says that the tree has none, so that they are all those that stand in the file. */
export async function pagesOf(pdf: Pdf): Promise<{ pages: Page[]; branches: Set<number>; areLoose: boolean }> {
    const pages: Page[] = [];
    const branches = new Set<number>();
    async function visit(ref: Value, inherited: Dict): Promise<void> {
        if (!isRef(ref) || branches.has(ref.number)) return;
        const node = await dictOf(ref);
        if (!node) return;
        if (!node.has("Kids") && (await nameIn(node, "Type")) !== "Pages") {
            pages.push({ pdf, number: pages.length + 1, ref, inherited });
            return;
        }
        branches.add(ref.number);
        const own = [...node].filter(([key]) => INHERITED.includes(key));
        for (const kid of await listIn(node, "Kids")) await visit(kid, new Map([...inherited, ...own]));
    }
    await visit(pdf.catalog.get("Pages") ?? null, new Map());
    const areLoose = !pages.length;
    const count = (await numberIn(await dictIn(pdf.catalog, "Pages"), "Count")) ?? Infinity;
    if (areLoose || (pdf.isBroken && pages.length < count)) await addLoose(pdf, pages);
    return { pages, branches, areLoose };
}

/** Adds the pages that hang on nothing any more, as when the end of a file is missing. */
async function addLoose(pdf: Pdf, pages: Page[]): Promise<void> {
    const found = new Set(pages.map(({ ref }) => ref.number));
    for (const number of pdf.numbers()) {
        const ref = { home: pdf, number };
        const dict = await dictOf(ref);
        // What has `Kids` is a branch, whatever it says of itself. In a new file it would hide pages of the others.
        const isPage = !dict?.has("Kids") && (await nameIn(dict, "Type")) === "Page";
        if (!isPage || found.has(number) || (found.size && (await isOut(number, dict)))) continue;
        pages.push({ pdf, number: pages.length + 1, ref, inherited: new Map() });
    }
}

/**
 * Whether a page was taken out of the document: each branch above it is still there, and one has all its pages without
 * it.
 */
async function isOut(number: number, page: Dict | undefined): Promise<boolean> {
    const passed = new Set<number>();
    let [at, dict] = [number, page];
    while (!passed.has(at)) {
        passed.add(at);
        const parent = dict?.get("Parent") ?? null;
        // Above the tree of another document, whose pages were joined with those of this one, there is nothing.
        if (!isRef(parent)) return passed.size > 1;
        dict = await dictOf(parent);
        if (!dict) return false;
        const kids = await listIn(dict, "Kids");
        if (!kids.some((kid) => isRef(kid) && kid.number === at)) return hasAll(dict, kids);
        at = parent.number;
    }
    // The branches above it go round in a circle, which only happens in a file that is damaged.
    return false;
}

/** Whether these are all the kids of a branch. Its end can be cut off. */
async function hasAll(branch: Dict, kids: readonly Value[]): Promise<boolean> {
    let left = (await numberIn(branch, "Count")) ?? Infinity;
    for (const kid of kids) {
        const dict = await dictOf(kid);
        left -= (dict?.has("Kids") && (await numberIn(dict, "Count"))) || 1;
    }
    return left <= 0;
}

/** What a page says of itself, with what the branches above it say. */
export async function dictOfPage({ ref, inherited }: Page): Promise<Dict> {
    return new Map([...inherited, ...((await dictOf(ref)) ?? [])]);
}
