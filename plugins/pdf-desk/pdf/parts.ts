// What a document has beside its pages when these are parts of a file, or come from several.

import { joinedAttachments } from "./attachments.ts";
import { resourcesUsed } from "./content.ts";
import type { Draft } from "./draft.ts";
import { joinedForm } from "./fields.ts";
import type { Pdf } from "./file.ts";
import { joinedLayers } from "./layers.ts";
import { isNumbered, leadsIn, type LeadOf } from "./leads.ts";
import { addBookmarks, bookmarksLeft, bookmarksOf, type Bookmark } from "./outline.ts";
import type { Page, Placed } from "./pages.ts";
import { dictIn, dictOf, dictWith, isRef, listIn, nameIn, nameOf, RefMap, type Dict, type Value } from "./values.ts";

/** What of a file's catalog holds for a part of it, too. */
const FOR_PARTS = ["Lang", "ViewerPreferences", "PageLayout", "OutputIntents"];

/** The catalog for `placed`, whose pages are in `draft` already. */
export async function catalogOfParts(placed: readonly Placed[], draft: Draft): Promise<Dict> {
    const pages = Map.groupBy(
        placed.map(({ page }) => page),
        ({ pdf }) => pdf,
    );
    const pdfs = [...pages.keys()];
    const drawn = new RefMap<true>();
    const bookmarks: Bookmark[] = [];
    const isWhole = (pdf: Pdf) => pages.get(pdf)?.length === pdf.pages.length;
    for (const [pdf, own] of pages) {
        const leadOf = await leadsIn(pdf);
        for (const page of own) await cutOut(page, draft, leadOf, drawn);
        const kids = bookmarksLeft(await bookmarksOf(pdf), draft, isWhole(pdf));
        const lead = { page: own[0].ref, view: [nameOf("Fit")], isNumbered: false };
        // When there are several files, each has a bookmark with its name above its own.
        if (pdfs.length === 1) bookmarks.push(...kids);
        else bookmarks.push({ title: pdf.item.stem, lead, isOpen: false, kids });
    }
    const form = await joinedForm(pdfs, draft, drawn);
    // What is attached belongs to the whole of a file.
    const attachments = await joinedAttachments(pdfs.filter(isWhole));
    const catalog = dictWith({
        AcroForm: form ? draft.add(form) : null,
        OCProperties: (await joinedLayers(pdfs)) ?? null,
        Names: attachments ? dictWith({ EmbeddedFiles: attachments }) : null,
        Outlines: bookmarks.length ? addBookmarks(draft, bookmarks) : null,
    });
    if (pdfs.length > 1) return catalog.set("PageMode", nameOf("UseOutlines"));
    for (const key of FOR_PARTS) catalog.set(key, pdfs[0].catalog.get(key) ?? null);
    return catalog;
}

/** Has the links on a page of a whole file lead to other pages themselves where they only give their numbers. */
export async function pinLinks({ pdf, ref }: Page, draft: Draft): Promise<void> {
    const leadOf = await leadsIn(pdf);
    const annotations: Value[] = [];
    for (const annotation of await listIn(await dictOf(await draft.valueOf(ref)), "Annots")) {
        const lead = await leadOf((await dictOf(annotation)) ?? new Map());
        annotations.push(isNumbered(lead) ? await annotationLeft(annotation, draft, leadOf) : annotation);
    }
    if (annotations.length) await draft.edit(ref, dictWith({ Annots: annotations }));
}

/** Takes from a page what leads to the rest of its file. Adds to `drawn` what lies on the page, such as fields. */
async function cutOut(page: Page, draft: Draft, leadOf: LeadOf, drawn: RefMap<true>): Promise<void> {
    const dict = (await dictOf(await draft.valueOf(page.ref))) ?? new Map();
    const annotations: Value[] = [];
    for (const annotation of await listIn(dict, "Annots")) {
        const left = await annotationLeft(annotation, draft, leadOf);
        if (left) annotations.push(left);
        if (left && isRef(left)) drawn.set(left, true);
    }
    // The last two belong to articles and to the structure of the document, which only a whole one has.
    const changes = dictWith({ Annots: annotations.length ? annotations : null, B: null, StructParents: null });
    const resources = dict.get("Resources") ?? null;
    const lists = [resources, ...((await dictOf(resources))?.values() ?? [])];
    // Only a list that stands by itself can be the one of other pages as well.
    const canBeShared = page.inherited.has("Resources") || lists.some(isRef);
    if (canBeShared) changes.set("Resources", await resourcesUsed(dict));
    await draft.edit(page.ref, changes);
}

/** A link or something else that lies on a page. A link whose page is gone goes, too, and any other one says it by itself. */
async function annotationLeft(annotation: Value, draft: Draft, leadOf: LeadOf): Promise<Value> {
    const dict = await dictOf(annotation);
    if (!dict) return null;
    const lead = await leadOf(dict);
    if (lead === "outside") return annotation;
    const isThere = lead !== "nowhere" && draft.placeOf(lead.page);
    if (!isThere && (await nameIn(dict, "Subtype")) === "Link") return null;
    const target = isThere ? [lead.page, ...lead.view] : null;
    const action = await dictIn(dict, "A");
    // Beside the page, `SD` can name a place in the structure of the document, which would bring all of that along.
    const change = dict.has("Dest")
        ? dictWith({ Dest: target })
        : dictWith({ A: target && new Map([...(action ?? []), ["D", target], ["SD", null]]) });
    if (!isRef(annotation)) return new Map([...dict, ...change]);
    await draft.edit(annotation, change);
    return annotation;
}
