// The links in a text, and where they lead.

import type { Span } from "./blocks.ts";
import { haveSameOwner, hostOf } from "./hosts.ts";
import { withoutEnd } from "./lines.ts";

/** The address of a page on the web or of somebody's mail, as it can stand in a link. For all others there is nothing. */
export function linkTo(address: string): string | undefined {
    const url = URL.parse(address.trim());
    if (!url || !["http:", "https:", "mailto:"].includes(url.protocol)) return undefined;
    return url.href.replaceAll("\\", "%5C");
}

const ON_THE_WEB = /\bhttps?:\/\/[^\s<>"]+/gi;

/** A plain text with the addresses in it as links. */
export function withLinks(text: string): Span[] {
    const spans: Span[] = [];
    let done = 0;
    for (const { 0: found, index } of text.matchAll(ON_THE_WEB)) {
        const address = withoutEnding(found);
        const link = linkTo(address);
        if (!link) continue;
        if (index > done) spans.push({ text: text.slice(done, index) });
        spans.push({ text: address, link });
        done = index + address.length;
    }
    if (done < text.length) spans.push({ text: text.slice(done) });
    return spans;
}

/** What ends the sentence doesn't belong to the address, and neither does the second one of the brackets around it. */
function withoutEnding(found: string): string {
    const address = withoutEnd(found, ENDS);
    const isInBrackets = address.endsWith(")") && address.split("(").length < address.split(")").length;
    return isInBrackets ? withoutEnd(address.slice(0, -1), ENDS) : address;
}

const ENDS = ".,;:!?'*";

/** A link that shows the address of one server and leads to another. */
export interface Misleading {
    readonly shown: string;
    readonly leadsTo: string;
}

export function misleadingIn(spans: readonly Span[]): Misleading[] {
    const found = new Map<string, Misleading>();
    for (const { text, link } of spans) {
        const shown = link ? hostShownIn(text) : undefined;
        const leadsTo = hostOf(link ?? "");
        if (shown && !haveSameOwner(shown, leadsTo)) found.set(`${shown} ${leadsTo}`, { shown, leadsTo });
    }
    return Array.from(found.values());
}

/** How the name of a server ends, and hardly ever that of a file, which can be the text of a link as well. */
const ENDS_A_HOST = /\.(com|net|org|gov|edu|info|biz|(?!cs|gz|js|md|py|rb|rs|sh|so|ts|vb)[a-z]{2})$/i;

/** The longest text that is taken for an address. */
const LONGEST = 300;

/** The server that somebody expects who reads the `text` of a link. */
function hostShownIn(text: string): string | undefined {
    const address = /^(https?:\/\/|www\.|[^\s@/]+@)?([^\s/:?#@]+\.[^\s/:?#@]+)(?:[/:?#]\S*)?$/i;
    const [, begin, host] = (text.length < LONGEST && address.exec(text.trim())) || [];
    if (!host || !(begin || ENDS_A_HOST.test(host))) return undefined;
    // This writes it as a browser does, and so as the address of the link has it.
    return URL.parse(`https://${host}`)?.hostname;
}
