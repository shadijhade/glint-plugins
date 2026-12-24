// The files that are attached to a document.

import { latin, toBytes } from "./bytes.ts";
import type { Pdf } from "./file.ts";
import { entriesOf } from "./trees.ts";
import { dictIn, dictWith, isText, type Dict, type Value } from "./values.ts";

/** The attachments of all `pdfs`, by the names that they have in their lists. There is nothing when none has any. */
export async function joinedAttachments(pdfs: Iterable<Pdf>): Promise<Dict | undefined> {
    const files = new Map<string, Value>();
    for (const pdf of pdfs) {
        const names = await dictIn(pdf.catalog, "Names");
        for await (const [key, value] of entriesOf(names?.get("EmbeddedFiles"), "Names")) {
            if (!isText(key)) continue;
            // What the person sees is another name, which stands with the file itself.
            let name = latin(key);
            while (files.has(name)) name += "+";
            files.set(name, value);
        }
    }
    if (!files.size) return undefined;
    // Readers look for a name by halves, so the list has to be in order.
    const sorted = [...files].sort(([one], [other]) => (one < other ? -1 : 1));
    return dictWith({ Names: sorted.flatMap(([name, value]) => [toBytes(name), value]) });
}
