// The bookmarks of a document, which readers show beside the pages.

import type { Draft } from "./draft.ts";
import type { Pdf } from "./file.ts";
import { isNumbered, leadsIn, type Lead } from "./leads.ts";
import { oncePer } from "./memory.ts";
import { textBytes, textOf } from "./text.ts";
import { dictIn, dictOf, dictWith, isRef, numberIn, textIn, type Dict, type Ref } from "./values.ts";

export interface Bookmark {
    readonly title: string;
    readonly lead: Lead;
    /** Whether those below it are shown from the beginning. */
    readonly isOpen: boolean;
    /** What else its file says of it, such as its color. */
    readonly look?: Dict;
    readonly kids: readonly Bookmark[];
}

export const bookmarksOf = oncePer(async (pdf: Pdf): Promise<readonly Bookmark[]> => {
    const leadOf = await leadsIn(pdf);
    const seen = new Set<number>();
    async function below(parent: Dict | undefined): Promise<Bookmark[]> {
        const bookmarks: Bookmark[] = [];
        let next = parent?.get("First") ?? null;
        while (isRef(next) && !seen.has(next.number)) {
            seen.add(next.number);
            const dict = await dictOf(next);
            if (!dict) break;
            const title = textOf((await textIn(dict, "Title")) ?? new Uint8Array());
            const isOpen = ((await numberIn(dict, "Count")) ?? 0) > 0;
            bookmarks.push({ title, lead: await leadOf(dict), isOpen, look: dict, kids: await below(dict) });
            next = dict.get("Next") ?? null;
        }
        return bookmarks;
    }
    return below(await dictIn(pdf.catalog, "Outlines"));
});

/**
 * Those of `bookmarks` whose page is still there, and those that have one of these below them. The ones that open
 * something else, or nothing, belong to the whole of a file.
 */
export function bookmarksLeft(bookmarks: readonly Bookmark[], draft: Draft, isWhole: boolean): Bookmark[] {
    return bookmarks.flatMap((bookmark) => {
        const kids = bookmarksLeft(bookmark.kids, draft, isWhole);
        const { lead } = bookmark;
        const isThere = lead === "outside" ? isWhole : lead !== "nowhere" && draft.placeOf(lead.page) !== undefined;
        if (!isThere && !kids.length) return [];
        // One whose own page is gone leads to where the first below it does.
        return [{ ...bookmark, lead: isThere ? lead : kids[0].lead, kids }];
    });
}

/** Whether one of `bookmarks` only gives the number of its page. */
export const areNumbered = (bookmarks: readonly Bookmark[]): boolean =>
    bookmarks.some(({ lead, kids }) => isNumbered(lead) || areNumbered(kids));

/** Adds `bookmarks` to `draft`. */
export function addBookmarks(draft: Draft, bookmarks: readonly Bookmark[]): Ref {
    const root = draft.add();
    draft.set(root, addBelow(draft, root, bookmarks).set("Count", shownOf(bookmarks)));
    return root;
}

/** Adds them with `parent` above them. Gives what that one has to say of them. */
function addBelow(draft: Draft, parent: Ref, bookmarks: readonly Bookmark[]): Dict {
    const refs = bookmarks.map(() => draft.add());
    for (const [at, { title, lead, isOpen, look, kids }] of bookmarks.entries()) {
        const dict = dictWith({
            Title: textBytes(title),
            Parent: parent,
            Prev: refs[at - 1] ?? null,
            Next: refs[at + 1] ?? null,
            Dest: typeof lead === "object" ? [lead.page, ...lead.view] : null,
            A: (lead === "outside" && look?.get("A")) || null,
            C: look?.get("C") ?? null,
            F: look?.get("F") ?? null,
        });
        if (kids.length) dict.set("Count", isOpen ? shownOf(kids) : -shownOf(kids));
        draft.set(refs[at], new Map([...dict, ...addBelow(draft, refs[at], kids)]));
    }
    return dictWith({ First: refs.at(0) ?? null, Last: refs.at(-1) ?? null });
}

/** How many lines a reader shows for them at first. */
function shownOf(bookmarks: readonly Bookmark[]): number {
    return bookmarks.reduce((sum, { isOpen, kids }) => sum + 1 + (isOpen ? shownOf(kids) : 0), 0);
}
