// What draws a page: its content, and the fonts, pictures and the like that this calls by names.

import { joined, latin, toBytes, type Bytes } from "./bytes.ts";
import { unpacked } from "./filters.ts";
import { dictOf, isStream, nameIn, resolved, type Dict, type Value } from "./values.ts";

/** The content of a page, which can be cut into several streams between two words. */
export async function contentOf(page: Dict): Promise<Bytes> {
    const contents = await resolved(page.get("Contents"));
    const parts: Bytes[] = [];
    for (const value of Array.isArray(contents) ? contents : [contents]) {
        const stream = await resolved(value);
        if (isStream(stream)) parts.push((await unpacked(stream)) ?? new Uint8Array(), toBytes("\n"));
    }
    return joined(parts);
}

/** What the plain colors of a page are exactly. Where a page has this, it counts without being called. */
const UNCALLED = new Set(["DefaultGray", "DefaultRGB", "DefaultCMYK"]);

/**
 * The resources of a page without those that it doesn't use. Many a program has one list of them for all pages, and with
 * that a single page would take the pictures of the whole document along.
 */
export async function resourcesUsed(page: Dict): Promise<Value> {
    const all = (await dictOf(page.get("Resources"))) ?? new Map<string, Value>();
    const needed = namesIn(latin(await contentOf(page))).union(UNCALLED);
    const used: Dict = new Map();
    for (const [kind, value] of all) {
        const things = await dictOf(value);
        if (!things) used.set(kind, value);
        else used.set(kind, new Map([...things].filter(([name]) => needed.has(name))));
    }
    return (await needsMore(used)) ? all : used;
}

/** All names in a content. In the bytes of a picture there may be more that look like one, which does no harm. */
function namesIn(content: string): Set<string> {
    const names = content.matchAll(/\/([^\0\t\n\f\r ()<>[\]{}/%]*)/g);
    const code = (_: string, digits: string) => String.fromCharCode(parseInt(digits, 16));
    return new Set(Array.from(names, ([, name]) => name.replace(/#([0-9A-Fa-f]{2})/g, code)));
}

/** Whether something in `resources` draws with those of the page, as it has none of its own. Old files have such things. */
async function needsMore(resources: Dict): Promise<boolean> {
    const things = [
        ...((await dictOf(resources.get("XObject"))) ?? []),
        ...((await dictOf(resources.get("Font"))) ?? []),
    ];
    for (const [, value] of things) {
        const thing = await dictOf(value);
        const kind = await nameIn(thing, "Subtype");
        if ((kind === "Form" || kind === "Type3") && !thing?.has("Resources")) return true;
    }
    return false;
}
