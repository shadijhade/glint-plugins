// A document to be written: pages of one or more files in any order, with what belongs to them.

import { Draft } from "./draft.ts";
import { signedFields } from "./fields.ts";
import type { Pdf } from "./file.ts";
import { unpacked } from "./filters.ts";
import { labelAt, labelsOf, labelTree, type Label } from "./labels.ts";
import { addBookmarks, areNumbered, bookmarksOf } from "./outline.ts";
import { dictOfPage, type Placed } from "./pages.ts";
import { catalogOfParts, pinLinks } from "./parts.ts";
import { dictIn, dictWith, isRef, isText, listIn, nameOf, numberIn, streamIn, streamOf } from "./values.ts";
import type { Dict, Ref } from "./values.ts";
import { withoutClaims, xmlOf } from "./xmp.ts";

/** What each page needs, for one that lacks it. Only a broken file has a page without a size. It gets a sheet of Letter. */
const NEEDED = dictWith({ MediaBox: [0, 0, 612, 792], Resources: new Map() });

/** All pages of a file as they are. */
export const allOf = (pdf: Pdf): Placed[] => pdf.pages.map((page) => ({ page, turn: 0 }));

/** A document with these pages in this order. Each can be there once. */
export async function documentOf(placed: readonly Placed[]): Promise<Draft> {
    const draft = new Draft();
    const pdfs = [...new Set(placed.map(({ page }) => page.pdf))];
    const [pdf] = pdfs;
    const isWhole = pdfs.length === 1 && placed.length === pdf.pages.length;
    const pages = await placePages(placed, pdfs, draft);
    for (const signed of pdfs)
        for (const field of await signedFields(signed)) await draft.edit(field, dictWith({ V: null }));

    const catalog = isWhole ? await catalogOf(placed, draft) : await catalogOfParts(placed, draft);
    const labels = await labelsLeft(placed);
    const root = dictWith({ Type: nameOf("Catalog"), Pages: pages, PageLabels: labels ? labelTree(labels) : null });
    if (pdfs.length === 1) {
        root.set("Metadata", await metadataOf(pdf, draft));
        const info = pdf.trailer.get("Info") ?? null;
        draft.trailer.set("Info", info && !isRef(info) ? draft.add(info) : info);
    }
    const [id = null] = await listIn(pdf.trailer, "ID");
    if (isWhole && isText(id)) draft.id = id;
    draft.trailer.set("Root", draft.add(new Map([...catalog, ...root])));
    return draft;
}

/** Puts the pages on a new tree, and takes all others of their files out. */
async function placePages(placed: readonly Placed[], pdfs: readonly Pdf[], draft: Draft): Promise<Ref> {
    for (const pdf of pdfs) {
        for (const { ref } of pdf.pages) draft.set(ref, null);
        for (const number of pdf.branches) draft.set({ home: pdf, number }, null);
    }
    const tree = draft.add();
    for (const { page, turn } of placed) {
        const dict = await dictOfPage(page);
        const turned = ((await numberIn(dict, "Rotate")) ?? 0) + turn;
        const place = dictWith({ Type: nameOf("Page"), Parent: tree, Rotate: ((turned % 360) + 360) % 360 });
        draft.set(page.ref, new Map([...NEEDED, ...dict, ...place]));
    }
    const kids = placed.map(({ page }) => page.ref);
    draft.set(tree, dictWith({ Type: nameOf("Pages"), Kids: kids, Count: kids.length }));
    return tree;
}

/** The catalog of a whole file. It keeps all that it has but the proof of its signatures. */
async function catalogOf(placed: readonly Placed[], draft: Draft): Promise<Dict> {
    const { pdf } = placed[0].page;
    const form = await dictIn(pdf.catalog, "AcroForm");
    const isArranged = placed.some(({ page, turn }, at) => turn || page.number !== at + 1);
    // Such a template says itself which page comes when, and a reader that knows it would go by that.
    const changes = dictWith(isArranged ? { SigFlags: null, XFA: null } : { SigFlags: null });
    const left = dictWith({ Perms: null, DSS: null });
    if (form) left.set("AcroForm", draft.add(new Map([...form, ...changes])));
    if (isArranged) {
        for (const { page } of placed) await pinLinks(page, draft);
        const bookmarks = await bookmarksOf(pdf);
        if (areNumbered(bookmarks)) left.set("Outlines", addBookmarks(draft, bookmarks));
    }
    return new Map([...pdf.catalog, ...left]);
}

/** What the pages are called, if one of the files says something of it. The others count by their new place then. */
async function labelsLeft(placed: readonly Placed[]): Promise<Label[] | undefined> {
    let isNamed = false;
    const labels: Label[] = [];
    for (const [at, { page }] of placed.entries()) {
        const own = await labelsOf(page.pdf);
        isNamed ||= own !== undefined;
        labels.push(own?.[page.number - 1] ?? labelAt(at));
    }
    return isNamed ? labels : undefined;
}

/** What a file says of itself in XMP. It can't claim any more to follow a standard, as nobody has checked the new file. */
async function metadataOf(pdf: Pdf, draft: Draft): Promise<Ref | null> {
    const stream = await streamIn(pdf.catalog, "Metadata");
    const bytes = stream && (await unpacked(stream));
    if (!bytes) return null;
    const dict = dictWith({ Type: nameOf("Metadata"), Subtype: nameOf("XML") });
    return draft.add(streamOf(dict, new TextEncoder().encode(withoutClaims(xmlOf(bytes)))));
}
