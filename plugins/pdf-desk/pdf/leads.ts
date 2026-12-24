// Where links and bookmarks lead: to a place on a page, out of the document, or nowhere any more.

import { latin } from "./bytes.ts";
import type { Pdf } from "./file.ts";
import { oncePer } from "./memory.ts";
import { entriesOf } from "./trees.ts";
import { dictIn, isDict, isName, isNumber, isRef, isText, nameIn, resolved } from "./values.ts";
import type { Dict, Ref, Value } from "./values.ts";

/** A place on a page. */
export interface Destination {
    readonly page: Ref;
    /** Which part of the page is shown, and how large: `/XYZ 0 792 null` and the like. */
    readonly view: readonly Value[];
    /** Whether the file only gives the number of the page, which is another one once the pages have a new order. */
    readonly isNumbered: boolean;
}

export type Lead = Destination | "outside" | "nowhere";

export const isNumbered = (lead: Lead): boolean => typeof lead === "object" && lead.isNumbered;

/** Tells where a link or a bookmark leads, by its dictionary. */
export type LeadOf = (dict: Dict) => Promise<Lead>;

/** What tells it of the links and bookmarks of a file. */
export const leadsIn = oncePer(async (pdf: Pdf): Promise<LeadOf> => {
    const named = new Map<string, Value>();
    // The names of old files stand in the catalog itself, those of newer ones in a tree.
    for (const [name, value] of (await dictIn(pdf.catalog, "Dests")) ?? []) named.set(name, value);
    const names = await dictIn(pdf.catalog, "Names");
    for await (const [name, value] of entriesOf(names?.get("Dests"), "Names")) {
        if (isText(name)) named.set(latin(name), value);
    }

    async function destination(value: Value): Promise<Destination | "nowhere"> {
        let found = value;
        if (isName(found)) found = await resolved(named.get(found.name));
        else if (isText(found)) found = await resolved(named.get(latin(found)));
        if (isDict(found)) found = await resolved(found.get("D"));
        if (!Array.isArray(found)) return "nowhere";
        const [target, ...view] = found;
        // Links into other files give the number of a page. Some programs do that here, too, such as Word 2007.
        const page = isNumber(target) ? pdf.pages[target]?.ref : target;
        return page && isRef(page) ? { page, view, isNumbered: isNumber(target) } : "nowhere";
    }

    return async (dict) => {
        const action = await dictIn(dict, "A");
        const isInside = dict.has("Dest") || (await nameIn(action, "S")) === "GoTo";
        return isInside ? destination(await resolved(dict.get("Dest") ?? action?.get("D"))) : "outside";
    };
});
